#!/usr/bin/env perl
# Minimal Chrome DevTools Protocol CLI (WebSocket, core Perl only).
# Usage:
#   perl cdp.pl eval 'document.title'
#   perl cdp.pl shot /path/file.png
#   perl cdp.pl go 'http://localhost:8765/#/ar'
#   perl cdp.pl vp 1440 1000
#   perl cdp.pl wait 2.5
use strict;
use warnings;
use utf8;
binmode(STDOUT, ":encoding(UTF-8)");
binmode(STDERR, ":encoding(UTF-8)");
use IO::Socket::INET;
use IO::Select;
use MIME::Base64 qw(encode_base64 decode_base64);
use Digest::SHA qw(sha1);
use JSON::PP;
use Time::HiRes qw(time sleep);
use POSIX qw(ceil);

my $PORT = $ENV{CDP_PORT} || 9222;
my $cmd = shift(@ARGV) // 'eval';
my $id = 0;

sub http_get {
    my ($path) = @_;
    my $s = IO::Socket::INET->new(PeerAddr => "127.0.0.1", PeerPort => $PORT, Proto => "tcp", Timeout => 5)
        or die "cannot connect to CDP port $PORT: $!\n";
    binmode $s;
    print $s "GET $path HTTP/1.1\r\nHost: 127.0.0.1:$PORT\r\nConnection: close\r\n\r\n";
    my $buf = "";
    while ($buf !~ /\r\n\r\n/) { my $c; my $n = sysread($s, $c, 4096); last unless $n; $buf .= $c; }
    my ($head, $body) = split(/\r\n\r\n/, $buf, 2);
    my ($cl) = $head =~ /Content-Length:\s*(\d+)/i;
    while (defined $cl && length($body) < $cl) { my $c; my $n = sysread($s, $c, 65536); last unless $n; $body .= $c; }
    close $s;
    return $body;
}

my $targets = decode_json(http_get('/json/list'));
my ($page) = grep { ($_->{type} || '') eq 'page' } @$targets;
die "no page target\n" unless $page;
my $wsurl = $page->{webSocketDebuggerUrl};
die "no ws url\n" unless $wsurl;
my ($ws_host, $ws_port, $ws_path) = $wsurl =~ m{^ws://([^:/]+)(?::(\d+))?(/.*)$};
$ws_port ||= 80;

my $sock = IO::Socket::INET->new(PeerAddr => $ws_host, PeerPort => $ws_port, Proto => 'tcp', Timeout => 10)
    or die "ws connect failed: $!\n";
binmode $sock;
my $key = encode_base64(join('', map { chr(int(rand(256))) } 1..16), '');
$key =~ s/\r?\n//g;
print $sock "GET $ws_path HTTP/1.1\r\nHost: $ws_host:$ws_port\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: $key\r\nSec-WebSocket-Version: 13\r\n\r\n";
my $hdr = '';
while ($hdr !~ /\r\n\r\n/) { my $c; sysread($sock, $c, 1) or die "handshake failed\n"; $hdr .= $c; }
die "websocket handshake failed: $hdr\n" unless $hdr =~ /^HTTP\/1\.1 101/;

my $recvbuf = "";
print STDERR "HANDSHAKE_OK\n" if $ENV{CDP_DEBUG};
sub write_exact { my ($d) = @_; my $off = 0; while ($off < length($d)) { my $n = syswrite($sock, $d, length($d) - $off, $off); die "write failed: $!\n" unless defined $n; $off += $n; } }
sub read_more { my $b; my $n = sysread($sock, $b, 262144); print STDERR "READ n=".($n//"undef")."\n" if $ENV{CDP_DEBUG}; die "socket closed\n" unless defined $n && $n > 0; $recvbuf .= $b; }
sub ws_send {
    my ($payload, $op) = @_; $op //= 1;
    print STDERR "SEND op=$op len=".length($payload)."\n" if $ENV{CDP_DEBUG};
    my $len = length($payload);
    my $frame = pack('C', 0x80 | $op);
    if ($len < 126) { $frame .= pack('C', 0x80 | $len); }
    elsif ($len < 65536) { $frame .= pack('Cn', 0x80 | 126, $len); }
    else { $frame .= pack('CQ>', 0x80 | 127, $len); }
    my $mask = join('', map { chr(int(rand(256))) } 1..4);
    my $masked = '';
    my @m = unpack('C4', $mask);
    for (my $i = 0; $i < $len; $i++) { $masked .= chr(ord(substr($payload, $i, 1)) ^ $m[$i % 4]); }
    write_exact($frame . $mask . $masked);
}
sub ws_recv {
    my $msg = ""; my $msg_op = 1;
    while (1) {
        while (length($recvbuf) < 2) { read_more(); }
        my @h = unpack("C2", substr($recvbuf, 0, 2));
        my $fin = $h[0] & 0x80; my $op = $h[0] & 0x0f; my $masked = $h[1] & 0x80; my $len = $h[1] & 0x7f; my $off = 2;
        if ($len == 126) { while (length($recvbuf) < 4) { read_more(); } $len = unpack("n", substr($recvbuf, 2, 2)); $off = 4; }
        elsif ($len == 127) { while (length($recvbuf) < 10) { read_more(); } $len = unpack("Q>", substr($recvbuf, 2, 8)); $off = 10; }
        my $maskkey = "";
        if ($masked) { while (length($recvbuf) < $off + 4) { read_more(); } $maskkey = substr($recvbuf, $off, 4); $off += 4; }
        while (length($recvbuf) < $off + $len) { read_more(); }
        my $payload = substr($recvbuf, $off, $len);
        substr($recvbuf, 0, $off + $len, "");
        if ($masked) { my @m = unpack("C4", $maskkey); my $u = ""; for (my $i = 0; $i < $len; $i++) { $u .= chr(ord(substr($payload, $i, 1)) ^ $m[$i % 4]); } $payload = $u; }
        if ($op == 9) { ws_send($payload, 10); next; }
        if ($op == 8) { die "ws closed by peer\n"; }
        if ($op == 0) { $msg .= $payload; } else { $msg = $payload; $msg_op = $op; }
        return ($msg_op, $msg) if $fin;
    }
}
sub rpc {
    my ($method, $params) = @_;
    my $req = encode_json({ id => ++$id, method => $method, params => $params || {} });
    ws_send($req, 1);
    while (1) {
        my ($op, $payload) = ws_recv();
        next unless $op == 1;
        my $msg = eval { decode_json($payload) };
        next unless $msg && defined $msg->{id} && $msg->{id} == $id;
        return $msg;
    }
}

if ($cmd eq 'eval') {
    my $expr = join(' ', @ARGV);
    my $r = rpc('Runtime.evaluate', { expression => $expr, returnByValue => JSON::PP::true, awaitPromise => JSON::PP::true, userGesture => JSON::PP::true });
    if (exists $r->{result}{result}{value}) {
        my $v = $r->{result}{result}{value};
        print ref($v) ? encode_json($v) : $v, "\n";
    } elsif ($r->{result}{exceptionDetails}) {
        print STDERR encode_json($r->{result}{exceptionDetails}), "\n";
        exit 2;
    } else { print encode_json($r), "\n"; }
} elsif ($cmd eq 'shot') {
    my $path = shift(@ARGV) or die "usage: shot path\n";
    my $r = rpc('Page.captureScreenshot', { format => 'png', fromSurface => JSON::PP::true, captureBeyondViewport => JSON::PP::false });
    die encode_json($r) unless $r->{result}{data};
    open(my $fh, '>:raw', $path) or die $!;
    print $fh decode_base64($r->{result}{data}); close $fh;
    print "saved $path\n";
} elsif ($cmd eq 'go') {
    my $url = shift(@ARGV) or die "usage: go url\n";
    print encode_json(rpc('Page.navigate', { url => $url })), "\n";
} elsif ($cmd eq 'vp') {
    my ($w, $h) = @ARGV;
    print encode_json(rpc('Emulation.setDeviceMetricsOverride', { width => int($w), height => int($h), deviceScaleFactor => 1, mobile => JSON::PP::false })), "\n";
} elsif ($cmd eq 'wait') {
    sleep($ARGV[0] // 1);
    print "waited\n";
} elsif ($cmd eq 'method') {
    my $m = shift(@ARGV) or die "usage: method Name 'json'\n";
    my $p = @ARGV ? decode_json(shift(@ARGV)) : {};
    print encode_json(rpc($m, $p)), "\n";
} elsif ($cmd eq 'console') {
    # enable Runtime and print console messages for N seconds
    my $secs = $ARGV[0] // 3;
    rpc('Runtime.enable');
    my $end = time() + $secs;
    while (time() < $end) {
        my $sel = IO::Select->new($sock); my @ready = $sel->can_read(0.25);
        next unless @ready;
        my ($op, $payload) = ws_recv();
        next unless $op == 1;
        my $msg = eval { decode_json($payload) };
        next unless $msg && $msg->{method} && $msg->{method} =~ /^Runtime\.(consoleAPICalled|exceptionThrown)$/;
        my $text;
        if ($msg->{method} eq 'Runtime.consoleAPICalled') { $text = join(' ', map { $_->{value} // $_->{description} // '' } @{$msg->{params}{args}}); $text = '[' . $msg->{params}{type} . '] ' . $text; }
        else { $text = 'EXCEPTION ' . ($msg->{params}{exceptionDetails}{exception}{description} // encode_json($msg->{params})); }
        print $text, "\n";
    }
} else {
    die "unknown command $cmd\n";
}
close $sock;
