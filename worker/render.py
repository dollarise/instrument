import json, os, subprocess
from pathlib import Path

def probe(path):
    return json.loads(subprocess.run(["ffprobe","-v","error","-show_streams","-show_format","-of","json",str(path)],check=True,capture_output=True,text=True).stdout)

def duration(path, kind):
    info=probe(path); stream=next((s for s in info.get("streams",[]) if s.get("codec_type")==kind),None)
    if not stream: raise ValueError(f"File {path.name} tidak memiliki track {kind}.")
    value=float(stream.get("duration") or info["format"]["duration"])
    if value<=0: raise ValueError(f"Durasi file {path.name} tidak valid.")
    return value

def make_seamless_background(source_path, destination_path, source_duration):
    # Stillora Ambient requires one native 8-second, silent, seamless source.
    # Do not crossfade it: crossfading shortens the loop and changes the approved
    # 8-second cycle. Validate duration and compare the first/last visible frames.
    info = probe(source_path)
    streams = info.get("streams", [])
    video_stream = next((s for s in streams if s.get("codec_type") == "video"), None)
    if not video_stream:
        raise ValueError("Video latar tidak memiliki track video.")
    if any(s.get("codec_type") == "audio" for s in streams):
        raise ValueError("Video latar harus tanpa audio. Gunakan satu file musik Suno saja.")
    if abs(float(source_duration) - 8.0) > 0.10:
        raise ValueError(
            f"Durasi video latar harus tepat 8 detik; terdeteksi {source_duration:.3f} detik."
        )

    scale = ["-vf", "scale=64:36:flags=area", "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "pipe:1"]
    first = subprocess.run(
        ["ffmpeg", "-hide_banner", "-loglevel", "error", "-i", str(source_path), *scale],
        check=True, capture_output=True
    ).stdout
    last = subprocess.run(
        ["ffmpeg", "-hide_banner", "-loglevel", "error", "-sseof", "-0.05", "-i", str(source_path), *scale],
        check=True, capture_output=True
    ).stdout
    if not first or len(first) != len(last):
        raise ValueError("Gagal memeriksa kecocokan frame awal dan akhir video latar.")
    mean_difference = sum(abs(a - b) for a, b in zip(first, last)) / len(first)
    if mean_difference > 12.0:
        raise ValueError(
            f"Loop video latar belum mulus: perbedaan frame awal/akhir {mean_difference:.2f}/255 "
            "(batas 12). Buat ulang video latar 8 detik dengan frame awal dan akhir yang cocok."
        )
    return source_path

def make_seamless_audio(source_path, destination_path, source_duration):
    # Pre-render one short seamless loop per source. This avoids creating dozens
    # of split audio branches (and large adelay buffers) in the final 2-hour graph.
    fade = min(4.0, max(0.5, source_duration / 10.0))
    body_end = source_duration - fade
    graph = (
        "[0:a]asplit=3[whole][tail][head];"
        f"[whole]atrim=start={fade}:end={body_end:.3f},asetpts=PTS-STARTPTS[body];"
        f"[tail]atrim=start={body_end:.3f}:end={source_duration:.3f},asetpts=PTS-STARTPTS[tailclip];"
        f"[head]atrim=start=0:end={fade:.3f},asetpts=PTS-STARTPTS[headclip];"
        f"[tailclip][headclip]acrossfade=d={fade:.3f}:c1=tri:c2=tri[blend];"
        "[body][blend]concat=n=2:v=0:a=1[outa]"
    )
    log_path = destination_path.with_suffix(".loop.log")
    command = [
        "ffmpeg", "-hide_banner", "-y", "-i", str(source_path),
        "-filter_complex", graph, "-map", "[outa]",
        "-c:a", "aac", "-b:a", "192k", "-ar", "48000",
        "-threads", "1", "-filter_complex_threads", "1",
        str(destination_path),
    ]
    with log_path.open("w+", encoding="utf-8") as log_file:
        result = subprocess.run(command, stdout=subprocess.DEVNULL, stderr=log_file)
        if result.returncode:
            log_file.flush()
            log_file.seek(0)
            raise RuntimeError(f"Gagal membuat loop musik {source_path.name}: {log_file.read()[-3000:]}")
    return destination_path

def render(audio_paths, background_path, output_path, target_hours, progress_callback, rain_path=None, track_weights=None, target_duration_seconds=None):
    target=int(target_duration_seconds) if target_duration_seconds is not None else int(target_hours)*3600
    if target < 60 or target > 6 * 3600:
        raise ValueError("Durasi render harus antara 1 menit dan 6 jam.")
    if not audio_paths: raise ValueError("Minimal satu bagian musik harus tersedia.")
    track_durations=[duration(p,"audio") for p in audio_paths]
    bg_duration=duration(background_path,"video")
    if rain_path: duration(rain_path,"audio")
    looped_audio = [
        make_seamless_audio(p, output_path.with_name(f"music-loop-{i:02d}.m4a"), track_durations[i])
        for i, p in enumerate(audio_paths)
    ]
    seamless_background=make_seamless_background(
        background_path, output_path.with_name("background-seamless.mp4"), bg_duration
    )
    rain_index=len(audio_paths) if rain_path else None
    video_index=len(audio_paths)+(1 if rain_path else 0)
    fade_between=8.0
    weights=track_weights or [1.0]*len(audio_paths)
    if len(weights)!=len(audio_paths) or any(float(w)<=0 for w in weights):
        raise ValueError("Bobot durasi timeline tidak valid.")
    total_weight=sum(float(w) for w in weights)
    boundaries=[0.0]
    for weight in weights:
        boundaries.append(boundaries[-1]+target*float(weight)/total_weight)
    boundaries[-1]=float(target)
    filters=[]; labels=[]
    for i,source_duration in enumerate(track_durations):
        start=max(0.0,boundaries[i]-(fade_between if i else 0.0))
        end=boundaries[i+1]
        span=end-start
        fade_out=min(8.0,span/5)
        filters.append(
            f"[{i}:a]atrim=duration={span:.3f},"
            f"asetpts=PTS-STARTPTS+{start:.3f}/TB,"
            f"afade=t=in:st=0:d={fade_out:.3f},"
            f"afade=t=out:st={max(0,span-fade_out):.3f}:d={fade_out:.3f},"
            f"volume=0.72[music{i}]"
        )
        labels.append(f"[music{i}]")
    if rain_path:
        filters.append(f"[{rain_index}:a]atrim=duration={target:.3f},asetpts=PTS-STARTPTS,volume=0.28[rain]")
        labels.append("[rain]")
    filters.append("".join(labels)+f"amix=inputs={len(labels)}:duration=longest:dropout_transition=0:normalize=0,alimiter=limit=0.95[aout]")
    filters.append(f"[{video_index}:v]fps=30,scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p,trim=duration={target:.3f},setpts=PTS-STARTPTS[vout]")
    graph=";".join(filters); output_path.parent.mkdir(parents=True,exist_ok=True)
    log=output_path.with_suffix(".ffmpeg.log"); script=output_path.with_suffix(".filter.txt"); script.write_text(graph,encoding="utf-8")
    cmd=["ffmpeg","-hide_banner","-y"]
    for p in looped_audio: cmd += ["-stream_loop","-1","-i",str(p)]
    if rain_path: cmd += ["-stream_loop","-1","-i",str(rain_path)]
    cmd += ["-stream_loop","-1","-i",str(seamless_background),"-filter_complex_script",str(script),"-filter_complex_threads","1","-filter_threads","1","-map","[vout]","-map","[aout]","-t",str(target),"-c:v","libx264","-preset",os.getenv("FFMPEG_PRESET","ultrafast"),"-tune","zerolatency","-crf",os.getenv("FFMPEG_CRF","23"),"-pix_fmt","yuv420p","-c:a","aac","-b:a","192k","-ar","48000","-movflags","+faststart","-progress","pipe:1","-nostats","-threads","1","-x264-params","rc-lookahead=0:sync-lookahead=0:bframes=0:ref=1:scenecut=0",str(output_path)]
    with log.open("w+",encoding="utf-8") as lf:
        proc=subprocess.Popen(cmd,stdout=subprocess.PIPE,stderr=lf,text=True,bufsize=1); last=-1
        try:
            for line in proc.stdout or []:
                if line.startswith("out_time_ms="):
                    try:
                        pct=min(99,int((int(line.split("=",1)[1])/1_000_000)/target*100))
                        if pct!=last: progress_callback(pct); last=pct
                    except ValueError: pass
            code=proc.wait()
            if code:
                lf.flush(); lf.seek(0); raise RuntimeError(f"FFmpeg gagal (exit {code}): {lf.read()[-4000:]}")
            progress_callback(100)
        finally:
            if proc.poll() is None: proc.kill(); proc.wait()
            script.unlink(missing_ok=True)
    final=float(probe(output_path)["format"]["duration"])
    if abs(final-target)>1: raise RuntimeError(f"Durasi hasil tidak sesuai: {final:.2f} detik, target {target} detik.")
    return final,max(track_durations),bg_duration
