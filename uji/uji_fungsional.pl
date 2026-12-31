#!/usr/bin/env perl
# Uji fungsional AR-NetRack (19 kasus) melalui Chrome DevTools Protocol.
# Prasyarat: server lokal berjalan di ARN_BASE (default http://localhost:8765)
# dan Chrome headless dengan --remote-debugging-port=9222 + kamera palsu.
# Jalankan:  perl uji/uji_fungsional.pl
use strict;
use warnings;
use utf8;
use JSON::PP qw(encode_json decode_json);
use Time::HiRes qw(sleep);
use File::Basename qw(dirname);
use File::Spec;
use Cwd qw(abs_path);

my $here = abs_path(dirname(__FILE__));
my $base = $ENV{ARN_BASE} || 'http://localhost:8765';
my $cdp  = $ENV{ARN_CDP}  || File::Spec->catfile($here, 'cdp.pl');
my $logdir = $ENV{ARN_LOG} || File::Spec->catdir($here, '..', 'bukti');
my ($pass, $fail, $n) = (0, 0, 0);
my @rows;

sub emit {
    my ($s) = @_;
    utf8::encode($s) if utf8::is_utf8($s);
    print $s, "\n";
    push @rows, $s;
}
sub check {
    my ($name, $ok, $detail) = @_;
    $n++;
    $ok ? $pass++ : $fail++;
    emit sprintf("[%s] %02d %-28s %s", $ok ? 'LULUS' : 'GAGAL', $n, $name, $detail // '');
}
sub eval_js {
    my ($expr) = @_;
    open(my $fh, '-|', 'perl', $cdp, 'eval', $expr) or die "tidak dapat menjalankan cdp: $!";
    local $/; my $out = <$fh>; close $fh;
    $out //= '';
    $out =~ s/^\s+//;
    $out =~ s/\s+$//;
    return $out;
}
sub eval_json {
    my ($expr) = @_;
    my $out = eval_js($expr);
    my $v = eval { decode_json($out) };
    return $v;
}
sub method {
    my ($m, $p) = @_;
    open(my $fh, '-|', 'perl', $cdp, 'method', $m, encode_json($p || {})) or die $!;
    local $/; my $out = <$fh>; close $fh;
    return $out;
}
sub nav {
    my ($url, $wait) = @_;
    method('Page.navigate', { url => $url });
    for (1 .. 40) {
        sleep 0.15;
        my $ready = eval_js('document.readyState');
        last if $ready eq 'complete';
    }
    sleep($wait // 0.7);
}
sub go {
    my ($hash, $wait) = @_;
    nav("$base/#/$hash", $wait);
}
sub curl_status {
    my ($path) = @_;
    return `curl -sS -m 5 -o /dev/null -w '%{http_code} %{content_type}' '$base$path' 2>/dev/null`;
}
sub wait_model {
    my ($part, $tri_pattern, $tries) = @_;
    $tries ||= 50;
    my $last = '';
    for (1 .. $tries) {
        sleep 0.25;
        my $d = eval_json("JSON.stringify({m:document.body.dataset.model3d||'',p:document.body.dataset.modelPart||'',st:document.querySelector('#modelStatus3d')?.textContent||''})");
        $last = "loaded=" . ($d->{m} // '') . " part=" . ($d->{p} // '') . " status=[" . ($d->{st} // '') . "]";
        return (1, $last) if ($d->{m} // '') eq 'loaded' && ($d->{p} // '') eq $part && ($d->{st} // '') =~ /$tri_pattern/;
    }
    return (0, $last);
}

emit "AR-NetRack — log uji fungsional";
emit "Waktu: " . scalar(gmtime()) . " UTC";
emit "Base : $base";
emit "";

# 01 server
{
    my $c = curl_status('/');
    check('server_root', $c =~ /^200 text\/html/, $c);
}
# 02 MIME GLB + 404
{
    my $glb = curl_status('/models/rack.glb');
    my $nf  = `curl -sS -m 5 -o /dev/null -w '%{http_code}' '$base/tidak-ada' 2>/dev/null`;
    check('server_mime_glb_404', $glb =~ /^200 model\/gltf-binary/ && $nf eq '404', "glb=[$glb] 404=[$nf]");
}
# 03 halaman awal adalah Mode 3D dengan navigasi ringkas tanpa tombol ganda
{
    nav("$base/", 1.0);
    my $d = eval_json('JSON.stringify({t:document.title,h:document.querySelector("#view h1")?.textContent.trim()||"",nav:[...document.querySelectorAll("[data-nav-route]")].map(a=>a.dataset.navRoute),videos:document.querySelectorAll("video").length,active:document.querySelector("[data-nav-route].is-active")?.dataset.navRoute||"",cta:!!document.querySelector(".header-cta")})');
    check('default_mode3d', ($d->{t} // '') =~ /Mode 3D/
        && scalar(@{$d->{nav} || []}) == 4
        && join(',', @{$d->{nav} || []}) eq '3d,ar,katalog,panduan'
        && !($d->{cta} // 0)
        && ($d->{videos} // 0) == 0,
        "judul=[$d->{t}] nav=" . join(',', @{$d->{nav} || []}) . " cta=$d->{cta} video=$d->{videos}");
}
# 04 empat rute navigasi utama
{
    my @r = (['3d', 'Mode 3D'], ['ar', 'Mode AR'], ['katalog', 'Katalog Komponen'], ['panduan', 'Panduan']);
    my (@ok, @bad);
    for my $r (@r) {
        go($r->[0], 0.8);
        my $t = eval_js('document.title');
        my $active = eval_js('document.querySelector("[data-nav-route].is-active")?.dataset.navRoute || ""');
        if ($t =~ /\Q$r->[1]\E/ && $active eq $r->[0]) { push @ok, $r->[0]; }
        else { push @bad, "$r->[0](title=$t,active=$active)"; }
    }
    check('empat_rute_navigasi', scalar(@ok) == 4, "ok=" . join(',', @ok) . (@bad ? " gagal=" . join(',', @bad) : ''));
}
# 05 rute lama beranda/simulasi/detail diarahkan ke Mode 3D
{
    my @legacy = qw(beranda simulasi detail);
    my (@ok, @bad);
    for my $h (@legacy) {
        go($h, 0.6);
        my $cur = eval_json('JSON.stringify({hash:location.hash,title:document.title,sim:!!document.querySelector("#simRoot")})');
        if (($cur->{hash} // '') eq '#/3d' && ($cur->{title} // '') =~ /Mode 3D/ && !($cur->{sim} // 0)) { push @ok, $h; }
        else { push @bad, "$h(hash=$cur->{hash})"; }
    }
    check('legacy_hash_redirect', scalar(@ok) == 3, "ok=" . join(',', @ok) . (@bad ? " gagal=" . join(',', @bad) : ''));
}
# 06 Mode 3D: rak lengkap 10.160 segitiga tanpa kamera
{
    go('3d', 0.5);
    my ($ok, $st) = wait_model('ringkasan', '10\\.160');
    my $d = eval_json('JSON.stringify({videos:document.querySelectorAll("video").length,arjs:document.querySelectorAll("#arjs-video").length,marker:!!document.querySelector("a-marker"),scene:!!document.querySelector("a-scene"),canvas:!!document.querySelector("a-scene canvas")})');
    check('mode3d_rak_lengkap_10160', $ok && ($d->{videos} // 0) == 0 && !($d->{marker} // 0) && ($d->{canvas} // 0),
        "$st video=$d->{videos} arjs=$d->{arjs} marker=$d->{marker} canvas=$d->{canvas}");
}
# 07 Mode 3D: delapan pilihan tampilan
{
    my $d = eval_json('JSON.stringify({tabs:[...document.querySelectorAll(".part-tab")].map(b=>b.dataset.part),labels:[...document.querySelectorAll(".part-tab")].map(b=>b.textContent.trim()),body:document.querySelector(".inspector .panel-head h2")?.textContent||""})');
    my $tabs = join(',', @{$d->{tabs} || []});
    check('mode3d_delapan_pilihan', ($tabs eq 'ringkasan,rack_12u,patch_panel,switch_24,router,server_1u,access_point,kabel_utp') && scalar(@{$d->{tabs} || []}) == 8,
        "tab=$tabs judul_panel=[$d->{body}]");
}
# 08 Mode 3D: pilih Rack 12U standalone
{
    eval_js('document.querySelector(".part-tab[data-part=\\"rack_12u\\"]")?.click(); "ok"');
    my ($ok, $st) = wait_model('rack_12u', '3\\.120');
    my $d = eval_json('JSON.stringify({tab:document.querySelector(".part-tab.is-active")?.dataset.part||"",h3:document.querySelector(".part-copy h3")?.textContent||"",preview:!!document.querySelector(".part-body .part-media"),role:document.querySelector(".part-role")?.textContent||""})');
    check('mode3d_rack12u_3120', $ok && ($d->{tab} // '') eq 'rack_12u' && ($d->{h3} // '') eq 'Rack 12U' && !($d->{preview} // 0) && ($d->{role} // '') =~ /Fungsi dalam server/,
        "$st judul=[$d->{h3}] preview=$d->{preview}");
}
# 09 Mode 3D: pilih Patch Panel
{
    eval_js('document.querySelector(".part-tab[data-part=\\"patch_panel\\"]")?.click(); "ok"');
    my ($ok, $st) = wait_model('patch_panel', '1\\.144');
    my $d = eval_json('JSON.stringify({h3:document.querySelector(".part-copy h3")?.textContent||"",preview:!!document.querySelector(".part-body .part-media"),specs:document.querySelectorAll(".spec-list li").length,stats:document.querySelectorAll(".part-stats span").length,role:document.querySelector(".part-role")?.textContent||""})');
    check('mode3d_patch_panel_1144', $ok && ($d->{h3} // '') =~ /Patch Panel/i && !($d->{preview} // 0) && ($d->{specs} // 0) >= 3 && ($d->{stats} // 0) >= 4 && ($d->{role} // '') =~ /Fungsi dalam server/,
        "$st judul=[$d->{h3}] preview=$d->{preview} spek=$d->{specs} stat=$d->{stats}");
}
# 10 Mode 3D: pilih Access Point
{
    eval_js('document.querySelector(".part-tab[data-part=\\"access_point\\"]")?.click(); "ok"');
    my ($ok, $st) = wait_model('access_point', '624');
    my $d = eval_json('JSON.stringify({h3:document.querySelector(".part-copy h3")?.textContent||"",preview:!!document.querySelector(".part-body .part-media")})');
    check('mode3d_access_point_624', $ok && ($d->{h3} // '') =~ /Access Point/ && !($d->{preview} // 0),
        "$st judul=[$d->{h3}] preview=$d->{preview}");
}
# 11 Mode 3D: semua 8 model dapat dimuat bergantian
{
    my @parts = (
        ['ringkasan', '10\\.160'], ['rack_12u', '3\\.120'], ['patch_panel', '1\\.144'], ['switch_24', '1\\.312'],
        ['router', '656'], ['server_1u', '812'], ['access_point', '624'], ['kabel_utp', '884'],
    );
    my (@ok, @bad);
    for my $p (@parts) {
        eval_js("document.querySelector('.part-tab[data-part=\\\"$p->[0]\\\"]')?.click(); 'ok'");
        my ($ok, $st) = wait_model($p->[0], $p->[1]);
        if ($ok) { push @ok, $p->[0]; } else { push @bad, "$p->[0]($st)"; }
    }
    check('mode3d_semua_model', scalar(@ok) == 8, "ok=" . scalar(@ok) . "/8" . (@bad ? " gagal=" . join('; ', @bad) : ''));
}
# 12 Mode 3D: tidak ada video kamera maupun elemen AR
{
    my $d = eval_json('JSON.stringify({videos:document.querySelectorAll("video").length,arjs:document.querySelectorAll("#arjs-video").length,bodyVideos:document.querySelectorAll("body > video").length,marker:!!document.querySelector("a-marker"),streams:[...document.querySelectorAll("video")].filter(v=>v.srcObject).length})');
    check('mode3d_tanpa_kamera', ($d->{videos} // 0) == 0 && ($d->{arjs} // 0) == 0 && ($d->{bodyVideos} // 0) == 0 && !($d->{marker} // 0),
        "video=$d->{videos} arjs=$d->{arjs} bodyVideo=$d->{bodyVideos} marker=$d->{marker} stream=$d->{streams}");
}
# 13 Katalog komponen: 8 kartu, 8 fungsi, gambar
{
    go('katalog', 0.8);
    my $d = eval_json('JSON.stringify({cards:document.querySelectorAll(".catalog-card").length,roles:document.querySelectorAll(".catalog-role").length,img:document.querySelector(".catalog-card img")?.naturalWidth||0,title:document.title,active:document.querySelector("[data-nav-route].is-active")?.dataset.navRoute||"",sample:document.querySelector(".catalog-role")?.textContent||""})');
    check('katalog_komponen', ($d->{cards} // 0) == 8 && ($d->{roles} // 0) == 8 && ($d->{img} // 0) > 100
        && ($d->{title} // '') =~ /Katalog Komponen/ && ($d->{active} // '') eq 'katalog'
        && ($d->{sample} // '') =~ /Fungsi dalam server/,
        "kartu=$d->{cards} fungsi=$d->{roles} gambar=$d->{img} judul=[$d->{title}]");
}
# 14 Katalog -> klik Patch Panel membuka Mode 3D komponen tersebut
{
    eval_js('document.querySelector(".catalog-card[href*=\\"patch_panel\\"]")?.click(); "ok"');
    sleep(1.0);
    my ($ok, $st) = wait_model('patch_panel', '1\\.144');
    my $d = eval_json('JSON.stringify({hash:location.hash,h3:document.querySelector(".part-copy h3")?.textContent||"",role:document.querySelector(".part-role")?.textContent||"",videos:document.querySelectorAll("video").length})');
    check('katalog_ke_mode3d_part', $ok && ($d->{hash} // '') =~ /3d\?part=patch_panel/ && ($d->{h3} // '') =~ /Patch Panel/i
        && ($d->{role} // '') =~ /Fungsi dalam server/ && ($d->{videos} // 0) == 0,
        "$st hash=$d->{hash} judul=[$d->{h3}] video=$d->{videos}");
}
# 15 Mode AR: marker Hiro dan panel komponen tersedia
{
    go('ar', 1.0);
    my $d = eval_json('JSON.stringify({t:document.title,marker:document.querySelector("a-marker")?.getAttribute("preset")||"",tabs:document.querySelectorAll("#arStage").length?document.querySelectorAll(".part-tab").length:0,scene:!!document.querySelector("a-scene"),fallback:!!document.querySelector("#arFallback")})');
    check('mode_ar_scene_marker', ($d->{t} // '') =~ /Mode AR/ && ($d->{marker} // '') eq 'hiro' && ($d->{tabs} // 0) == 8 && ($d->{scene} // 0),
        "judul=[$d->{t}] marker=$d->{marker} tab=$d->{tabs} scene=$d->{scene}");
}
# 16 Kembali dari AR ke Mode 3D: tidak ada video kamera tertinggal
{
    sleep(1.2);
    go('3d', 1.0);
    sleep 1.0;
    my $d = eval_json('JSON.stringify({route:location.hash,videos:document.querySelectorAll("video").length,arjs:document.querySelectorAll("#arjs-video").length,bodyVideos:document.querySelectorAll("body > video").length,loaded:document.body.dataset.model3d||"",part:document.body.dataset.modelPart||""})');
    check('ar_cleanup_ke_3d', ($d->{videos} // 0) == 0 && ($d->{arjs} // 0) == 0 && ($d->{bodyVideos} // 0) == 0 && ($d->{loaded} // '') eq 'loaded',
        "route=$d->{route} video=$d->{videos} arjs=$d->{arjs} bodyVideo=$d->{bodyVideos} model=$d->{loaded} part=$d->{part}");
}
# 17 Panduan + marker
{
    go('panduan', 0.8);
    my $d = eval_json('JSON.stringify({steps:document.querySelectorAll(".guide-step").length,img:document.querySelector("img[src*=\\"marker-hiro\\"]")?.naturalWidth||0,link:!!document.querySelector("a[href*=\\"marker.html\\"]"),faq:document.querySelectorAll(".tip-card").length})');
    my $mk = curl_status('/marker.html');
    check('panduan_marker_lokal', ($d->{steps} // 0) >= 4 && ($d->{img} // 0) > 100 && ($d->{link} // 0) && $mk =~ /^200/ && ($d->{faq} // 0) >= 3,
        "langkah=$d->{steps} markerW=$d->{img} tips=$d->{faq} marker.html=[$mk]");
}
# 18 navigasi mobile
{
    method('Emulation.setDeviceMetricsOverride', { width => 390, height => 844, deviceScaleFactor => 1, mobile => JSON::PP::true });
    go('3d', 0.7);
    eval_js('document.querySelector("#navToggle")?.click(); "ok"');
    sleep 0.3;
    my $open = eval_json('JSON.stringify({open:document.querySelector("#mainNav")?.classList.contains("is-open"),aria:document.querySelector("#navToggle")?.getAttribute("aria-expanded"),vis:getComputedStyle(document.querySelector("#mainNav")).display})');
    eval_js('document.querySelector("#navToggle")?.click(); "ok"');
    sleep 0.3;
    my $closed = eval_js('document.querySelector("#mainNav")?.classList.contains("is-open") ? "1" : "0"');
    method('Emulation.setDeviceMetricsOverride', { width => 1440, height => 1000, deviceScaleFactor => 1, mobile => JSON::PP::false });
    check('navigasi_mobile', ($open->{open} // 0) && ($open->{aria} // '') eq 'true' && ($open->{vis} // '') eq 'flex' && $closed eq '0',
        "buka=$open->{open} aria=$open->{aria} display=$open->{vis} tutup=" . ($closed eq '0' ? 'ya' : 'tidak'));
}
# 19 AR fallback tanpa kamera + delapan GLB lokal
{
    my $prof = "/tmp/opencode/arn_fallback_prof_" . $$;
    system('rm', '-rf', $prof);
    my @cmd = ('timeout', '45', 'google-chrome', '--headless=new', "--user-data-dir=$prof", '--no-first-run', '--disable-extensions',
        '--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader',
        '--hide-scrollbars', '--window-size=1440,1000', '--virtual-time-budget=9500', '--dump-dom', "$base/#/ar");
    open(my $fh, '-|', @cmd) or die $!;
    local $/; my $dom = <$fh>; close $fh;
    system('rm', '-rf', $prof);
    my $has_fb = $dom =~ /id="arFallback"/ ? 1 : 0;
    my $hidden = $dom =~ /id="arFallback"[^>]*\bhidden\b/ ? 1 : 0;
    my $err = $dom =~ /id="arStatus"[^>]*data-state="error"/ ? 1 : 0;
    my $cob = $dom =~ /Coba Lagi|Mode 3D/i ? 1 : 0;
    my @files = qw(rack.glb rack_12u.glb patch_panel.glb switch_24.glb router.glb server_1u.glb access_point.glb kabel_utp.glb);
    my @ok;
    for my $f (@files) { my $s = curl_status("/models/$f"); push @ok, $f if $s =~ /^200 model\/gltf-binary/; }
    check('ar_fallback_dan_8_glb', $has_fb && !$hidden && $err && scalar(@ok) == 8,
        "fallback=$has_fb hidden=$hidden status_error=$err tombol=$cob glb=" . scalar(@ok) . "/8");
}

emit "";
emit "Ringkasan: $pass lulus, $fail gagal, total $n kasus";
mkdir($logdir) unless -d $logdir;
my $outfile = File::Spec->catfile($logdir, 'uji_fungsional.log');
open(my $lf, q{>:raw}, $outfile) or die $!;
print $lf join("\n", @rows), "\n";
close $lf;
emit "Log: $outfile";
exit($fail ? 1 : 0);
