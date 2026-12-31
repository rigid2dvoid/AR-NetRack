#!/usr/bin/env perl
# Uji fungsional AR-NetRack (16+ kasus) melalui Chrome DevTools Protocol.
# Prasyarat: server lokal berjalan di ARN_BASE (default http://localhost:8765)
# dan Chrome headless dengan --remote-debugging-port=9222.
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
sub go {
    my ($hash, $wait) = @_;
    method('Page.navigate', { url => "$base/#/$hash" });
    for (1 .. 40) {
        sleep 0.15;
        my $ready = eval_js('document.readyState');
        last if $ready eq 'complete' && length($hash) >= 0;
    }
    sleep($wait // 0.7);
}
sub go_fresh {
    my ($hash) = @_;
    method('Page.navigate', { url => "about:blank" });
    sleep 0.15;
    method('Page.navigate', { url => "$base/#/$hash" });
    for (1 .. 40) {
        sleep 0.15;
        my $ready = eval_js('document.readyState');
        last if $ready eq 'complete';
    }
}
sub curl_status {
    my ($path) = @_;
    return `curl -sS -m 5 -o /dev/null -w '%{http_code} %{content_type}' '$base$path' 2>/dev/null`;
}
sub curl_ok {
    my ($path) = @_;
    my $c = curl_status($path);
    my ($code) = split / /, $c;
    return defined $code && $code eq '200';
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
# 03 beranda
{
    go('beranda', 0.8);
    my $d = eval_json('JSON.stringify({t:document.title,h:document.querySelector("#view h1")?.textContent.trim(),steps:document.querySelectorAll(".step-card").length,stats:document.querySelectorAll(".stat-card").length,cta:!!document.querySelector("a[href=\\"#/ar\\"]")})');
    check('beranda_render', ($d->{t} // '') =~ /Beranda/ && length($d->{h} // '') > 10 && ($d->{steps} // 0) >= 4 && $d->{cta},
        "judul=[$d->{t}] langkah=$d->{steps} stat=$d->{stats} cta=$d->{cta}");
}
# 04 enam rute utama
{
    my @r = (
        ['ar', 'Mode AR'], ['3d', 'Mode 3D'], ['detail', 'Detail Objek'],
        ['simulasi', 'Simulasi'], ['panduan', 'Panduan'], ['beranda', 'Beranda'],
    );
    my (@ok, @bad);
    for my $r (@r) {
        go($r->[0], 0.8);
        my $t = eval_js('document.title');
        my $active = eval_js('document.querySelector("[data-nav-route].is-active")?.dataset.navRoute || ""');
        if ($t =~ /\Q$r->[1]\E/ && ($active eq $r->[0] || ($r->[0] eq "3d" && $active eq ""))) { push @ok, $r->[0]; }
        else { push @bad, "$r->[0](title=$t,active=$active)"; }
    }
    check('rute_navigasi', scalar(@ok) == 6, "ok=" . join(',', @ok) . (@bad ? " gagal=" . join(',', @bad) : ''));
}
# 05 rute tidak dikenal
{
    go('tidak-ada', 0.6);
    my $d = eval_json('JSON.stringify({nf:!!document.querySelector(".notfound"),txt:document.querySelector(".notfound")?.textContent||"",back:!!document.querySelector(".notfound a[href=\\"#/beranda\\"]")})');
    check('rute_404_hash', ($d->{nf} // 0) && ($d->{txt} // '') =~ /404/ && ($d->{back} // 0), "notfound=$d->{nf} kembali=$d->{back}");
}
# 06 detail: 7 kartu
{
    go('detail', 0.9);
    my $d = eval_json('JSON.stringify({cards:document.querySelectorAll(".asset-card").length,feature:document.querySelectorAll(".asset-card--feature").length,normal:document.querySelectorAll(".asset-card:not(.asset-card--feature)").length,imgs:[...document.querySelectorAll(".asset-card img")].filter(i=>i.complete&&i.naturalWidth>0).length})');
    check('detail_tujuh_aset', ($d->{normal} // 0) == 7 && ($d->{feature} // 0) == 1 && ($d->{imgs} // 0) >= 8,
        "aset=" . ($d->{normal} // 0) . " + rak_lengkap, kartu_total=" . ($d->{cards} // 0) . " gambar_termuat=" . ($d->{imgs} // 0));
}
# 07 detail: dialog
{
    eval_js('document.querySelector(".asset-card")?.click(); "ok"');
    sleep(0.4);
    my $d = eval_json('JSON.stringify({open:document.querySelector("#assetDialog")?.open===true,title:document.querySelector("#dialogTitle")?.textContent||"",specs:document.querySelectorAll("#dialogSpecs li").length,img:document.querySelector("#dialogImg")?.naturalWidth||0})');
    eval_js('document.querySelector("#dialogClose")?.click(); "ok"');
    sleep(0.2);
    my $closed = eval_json('JSON.stringify({open:document.querySelector("#assetDialog")?.open===true})');
    check('detail_dialog_buka_tutup', ($d->{open} // 0) && length($d->{title} // '') > 3 && ($d->{specs} // 0) >= 2 && !($closed->{open} // 0),
        "open=$d->{open} judul=[$d->{title}] spesifikasi=$d->{specs} imgW=$d->{img} tutup=" . (!$closed->{open} ? 'ya' : 'tidak'));
}
# 08 mode 3d: model termuat
{
    go('3d', 0.5);
    my $loaded = 0; my $st = '';
    for (1 .. 50) {
        sleep 0.25;
        my $d = eval_json('JSON.stringify({m:document.body.dataset.model3d||"",st:document.querySelector("#modelStatus3d")?.textContent||document.querySelector(".stage-chip")?.textContent||"",scene:!!document.querySelector("a-scene"),canvas:!!document.querySelector("a-scene canvas")})');
        $st = ($d->{st} // '') . " scene=$d->{scene} canvas=$d->{canvas}";
        if (($d->{m} // '') eq 'loaded' && ($d->{st} // '') =~ /10\.160/) { $loaded = 1; last; }
    }
    check('mode3d_model_10160', $loaded, $st);
}
# 09 inspector 3d
{
    my $before = eval_js('document.querySelector(".part-copy h3")?.textContent || ""');
    eval_js('document.querySelector(".part-tab[data-part=\\"patch_panel\\"]")?.click(); "ok"');
    sleep 0.4;
    my $d = eval_json('JSON.stringify({tab:document.querySelector(".part-tab.is-active")?.dataset.part||"",h3:document.querySelector(".part-copy h3")?.textContent||"",img:document.querySelector(".part-media img")?.getAttribute("src")||""})');
    check('inspector_3d_patch_panel', ($d->{tab} // '') eq 'patch_panel' && ($d->{h3} // '') =~ /Patch/i && ($d->{h3} // '') ne $before && ($d->{img} // '') =~ /patch_panel/,
        "tab=$d->{tab} judul=[$d->{h3}] img=$d->{img}");
}
# 10 simulasi intro
{
    go('simulasi', 0.8);
    my $d = eval_json('JSON.stringify({cases:document.querySelectorAll(".case-preview").length,start:!!document.querySelector("#sim-start"),rules:document.querySelectorAll(".sim-rule").length})');
    check('simulasi_intro', ($d->{cases} // 0) == 3 && ($d->{start} // 0) && ($d->{rules} // 0) == 3, "kasus=$d->{cases} aturan=$d->{rules}");
}
# 11 simulasi jawaban salah
{
    eval_js('document.querySelector("#sim-start")?.click(); "ok"');
    sleep 0.4;
    eval_js('document.querySelector(".option-btn[data-option=\\"0\\"]")?.click(); "ok"');
    sleep 0.4;
    my $d = eval_json('JSON.stringify({wrong:!!document.querySelector(".feedback.is-wrong"),correct:!!document.querySelector(".option-btn.is-correct"),next:!!document.querySelector("#sim-next"),feedback:(document.querySelector(".feedback strong")?.textContent||"")})');
    check('simulasi_jawaban_salah', ($d->{wrong} // 0) && ($d->{correct} // 0) && ($d->{next} // 0), "wrong=$d->{wrong} kunci=$d->{correct} umpan=[$d->{feedback}]");
}
# 12 simulasi lanjut sampai hasil
{
    my @ans = (1, 0, 2); my @chosen = (0, 0, 2); # kasus 1 sengaja salah, kasus 2 & 3 benar
    my $steps = 0;
    eval_js('document.querySelector("#sim-next")?.click(); "ok"'); sleep 0.35; $steps++;
    for my $i (1 .. 2) {
        eval_js("document.querySelector('.option-btn[data-option=\"$chosen[$i]\"]')?.click(); 'ok'");
        sleep 0.35;
        eval_js('document.querySelector("#sim-next")?.click(); "ok"');
        sleep 0.4; $steps++;
    }
    my $d = eval_json('JSON.stringify({res:!!document.querySelector(".sim-result"),score:document.querySelector(".score-ring__text strong")?.textContent||"",chips:document.querySelectorAll(".result-chips .chip").length,review:document.querySelectorAll(".review-list li").length,best:(()=>{try{return localStorage.getItem("arnetrack_best_score_v1")}catch(e){return null}})(),retry:!!document.querySelector("#sim-retry"),titles:[...document.querySelectorAll(".review-list li")].map(x=>x.className)})');
    check('simulasi_hasil_skor', ($d->{res} // 0) && ($d->{score} // '') eq '67' && ($d->{review} // 0) == 3 && ($d->{best} // '') eq '67' && ($d->{retry} // 0),
        "hasil=$d->{res} skor=$d->{score}/100 tinjauan=$d->{review} best=$d->{best} kelas=" . join(',', @{$d->{titles} || []}));
}
# 13 simulasi ulangi
{
    eval_js('document.querySelector("#sim-retry")?.click(); "ok"');
    sleep 0.4;
    my $d = eval_json('JSON.stringify({quiz:!!document.querySelector(".sim-quiz"),res:!!document.querySelector(".sim-result"),counter:document.querySelector(".sim-counter")?.textContent.replace(/\\s+/g," ").trim()||""})');
    check('simulasi_ulangi_reset', ($d->{quiz} // 0) && !($d->{res} // 0) && ($d->{counter} // '') =~ /1.*3/, "quiz=$d->{quiz} counter=[$d->{counter}]");
}
# 14 panduan + marker
{
    go('panduan', 0.8);
    my $d = eval_json('JSON.stringify({steps:document.querySelectorAll(".guide-step").length,img:document.querySelector("img[src*=\\"marker-hiro\\"]")?.naturalWidth||0,link:!!document.querySelector("a[href*=\\"marker.html\\"]"),faq:document.querySelectorAll(".tip-card").length})');
    my $mk = curl_status('/marker.html');
    check('panduan_marker_lokal', ($d->{steps} // 0) >= 4 && ($d->{img} // 0) > 100 && ($d->{link} // 0) && $mk =~ /^200/ && ($d->{faq} // 0) >= 3,
        "langkah=$d->{steps} markerW=$d->{img} tips=$d->{faq} marker.html=[$mk]");
}
# 15 navigasi mobile
{
    method('Emulation.setDeviceMetricsOverride', { width => 390, height => 844, deviceScaleFactor => 1, mobile => JSON::PP::true });
    go('beranda', 0.7);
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
# 16 AR fallback tanpa kamera (Chrome terpisah)
{
    my $prof = "/tmp/opencode/arn_fallback_prof_" . $$;
    system('rm', '-rf', $prof);
    my @cmd = ('timeout', '45', 'google-chrome', '--headless=new', "--user-data-dir=$prof", '--no-first-run', '--disable-extensions',
        '--no-sandbox', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader',
        '--hide-scrollbars', '--window-size=1440,1000', '--virtual-time-budget=9500', '--dump-dom', "$base/#/ar");
    open(my $fh, '-|', @cmd) or die $!;
    local $/; my $dom = <$fh>; close $fh;
    my $has_fb = $dom =~ /id="arFallback"/ ? 1 : 0;
    my $hidden = $dom =~ /id="arFallback"[^>]*\bhidden\b/ ? 1 : 0;
    my $err = $dom =~ /id="arStatus"[^>]*data-state="error"/ ? 1 : 0;
    my $cob = $dom =~ /Coba Lagi|Mode 3D/i ? 1 : 0;
    check('ar_fallback_tanpa_kamera', $has_fb && !$hidden && $err, "fallback=$has_fb hidden=$hidden status_error=$err tombol=$cob");
}
# 17 berkas model
{
    my @files = qw(rack.glb rack_12u.glb patch_panel.glb switch_24.glb router.glb server_1u.glb access_point.glb kabel_utp.glb);
    my @ok;
    for my $f (@files) { my $s = curl_status("/models/$f"); push @ok, $f if $s =~ /^200 model\/gltf-binary/; }
    check('delapan_glb_lokal', scalar(@ok) == 8, "ok=" . scalar(@ok) . "/8");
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
