#!/usr/bin/env perl
# AR-NetRack — server statis lokal tanpa dependensi eksternal (Perl core).
# Jalankan:  perl serve.pl 8000
use strict;
use warnings;
use IO::Socket::INET;
use File::Basename qw(dirname);
use File::Spec;
use Cwd qw(abs_path);

$SIG{PIPE} = 'IGNORE';
$SIG{CHLD} = 'IGNORE';

my $port = shift(@ARGV) || 8000;
$port =~ /^\d+$/ or die "Port tidak valid: $port\n";
my $root = abs_path(dirname(__FILE__));

my %MIME = (
    html => 'text/html; charset=utf-8', htm => 'text/html; charset=utf-8',
    css  => 'text/css; charset=utf-8',  js  => 'application/javascript; charset=utf-8',
    mjs  => 'application/javascript; charset=utf-8', json => 'application/json; charset=utf-8',
    glb  => 'model/gltf-binary',         gltf => 'model/gltf+json',
    png  => 'image/png',                 jpg => 'image/jpeg', jpeg => 'image/jpeg',
    svg  => 'image/svg+xml',             ico => 'image/x-icon', webp => 'image/webp',
    woff2 => 'font/woff2',               woff => 'font/woff', ttf => 'font/ttf',
    mp4  => 'video/mp4',                 webm => 'video/webm', pdf => 'application/pdf',
    txt  => 'text/plain; charset=utf-8', xml => 'application/xml; charset=utf-8',
    wasm => 'application/wasm',
);

my $server = IO::Socket::INET->new(
    LocalAddr => '127.0.0.1', LocalPort => $port, Listen => 128, ReuseAddr => 1, Proto => 'tcp',
) or die "Tidak dapat membuka port $port: $!\n";
print "AR-NetRack siap di http://localhost:$port\nRoot: $root\nTekan Ctrl+C untuk berhenti.\n";
$| = 1;

while (my $client = $server->accept) {
    my $pid = fork();
    if (!defined $pid) { close $client; next; }
    if ($pid == 0) {
        eval { handle_client($client, $root, \%MIME); };
        close $client;
        exit(0);
    }
    close $client;
}
close $server;

sub handle_client {
    my ($client, $root, $mime) = @_;
    binmode $client;
    my $line = <$client>;
    return if !defined $line;
    $line =~ s/\r?\n$//;
    my ($method, $target) = $line =~ m/^(\S+)\s+(\S+)/;
    return if !$method;
    # baca sisa header sampai baris kosong
    while (my $h = <$client>) { last if $h =~ /^\r?\n$/; }

    if ($method ne 'GET' && $method ne 'HEAD') {
        _send($client, 405, 'Method Not Allowed', 'text/plain; charset=utf-8', "405 Method Not Allowed\n", $method eq 'HEAD');
        return;
    }
    my $path = $target;
    $path =~ s/[?#].*$//;
    $path =~ s/%([0-9A-Fa-f]{2})/chr(hex($1))/ge;
    $path = '/index.html' if $path eq '/' || $path eq '';
    if ($path =~ /\.\./ || $path =~ /\0/) {
        _send($client, 403, 'Forbidden', 'text/plain; charset=utf-8', "403 Forbidden\n", $method eq 'HEAD');
        return;
    }
    my $file = File::Spec->catfile($root, split(m{/}, $path));
    if (-d $file) { $file = File::Spec->catfile($file, 'index.html'); }
    if (!-f $file) {
        my $notfound = "<!doctype html><meta charset=\"utf-8\"><title>404</title><body style=\"font-family:system-ui,sans-serif;background:#07111f;color:#eaf3ff;padding:40px\"><h1>404</h1><p>Berkas tidak ditemukan: " . _esc($path) . "</p><p><a style=\"color:#5eead4\" href=\"/\">Kembali ke AR-NetRack</a></p></body>";
        _send($client, 404, 'Not Found', 'text/html; charset=utf-8', $notfound, $method eq 'HEAD');
        return;
    }
    my ($ext) = $file =~ /\.([A-Za-z0-9]+)$/;
    my $type = $mime->{lc($ext || '')} || 'application/octet-stream';
    open(my $fh, '<:raw', $file) or do {
        _send($client, 500, 'Internal Server Error', 'text/plain; charset=utf-8', "500\n", $method eq 'HEAD');
        return;
    };
    my $size = -s $fh;
    my $extra = "Content-Type: $type\r\nContent-Length: $size\r\nCache-Control: no-store, max-age=0\r\nAccess-Control-Allow-Origin: *\r\nConnection: close\r\n";
    print $client "HTTP/1.1 200 OK\r\n$extra\r\n";
    if ($method ne 'HEAD') {
        my $buf;
        while (read($fh, $buf, 65536)) { print $client $buf or last; }
    }
    close $fh;
    print "[200] $method $path ($type, $size B)\n";
}

sub _send {
    my ($c, $code, $reason, $type, $body, $head_only) = @_;
    my $len = length($body);
    print $c "HTTP/1.1 $code $reason\r\nContent-Type: $type\r\nContent-Length: $len\r\nConnection: close\r\n\r\n";
    print $c $body unless $head_only;
}

sub _esc {
    my ($s) = @_;
    $s =~ s/&/&amp;/g; $s =~ s/</&lt;/g; $s =~ s/>/&gt;/g; $s =~ s/"/&quot;/g;
    return $s;
}
