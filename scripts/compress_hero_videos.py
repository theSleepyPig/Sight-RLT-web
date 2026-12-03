"""Create smaller homepage videos while keeping the original recordings intact."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import subprocess


SITE = Path(__file__).resolve().parents[1]
CLIPS = {
    "cable": "Cable/Sight-RLT/left_wrist.mp4",
    "charger": "Charger/Sight-RLT/right_wrist.mp4",
    "block": "Block/Sight-RLT/right_wrist.mp4",
    "whiteboard": "Whiteboard/Sight-RLT/left_wrist.mp4",
}


def encode(item, ffmpeg):
    name, source = item
    original = SITE / "assets/videos" / source
    target = SITE / "assets/videos/hero" / f"{name}.mp4"
    target.parent.mkdir(parents=True, exist_ok=True)
    temporary = target.with_suffix(".tmp.mp4")
    subprocess.run([
        ffmpeg, "-hide_banner", "-loglevel", "error", "-y", "-i", str(original),
        "-map", "0:v:0", "-an", "-map_metadata", "-1", "-map_chapters", "-1",
        "-vf", "scale=w='min(960,iw)':h=-2:flags=lanczos,setsar=1",
        "-c:v", "libx264", "-preset", "slow", "-crf", "23", "-threads", "2",
        "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(temporary),
    ], check=True)
    temporary.replace(target)
    return name, original.stat().st_size, target.stat().st_size


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--ffmpeg", default="ffmpeg")
    args = parser.parse_args()
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda item: encode(item, args.ffmpeg), CLIPS.items()))
    for name, before, after in results:
        print(f"{name}: {before / 1048576:.2f} → {after / 1048576:.2f} MiB "
              f"({100 * (1 - after / before):.1f}% smaller)")
    before = sum(r[1] for r in results)
    after = sum(r[2] for r in results)
    print(f"Total: {before / 1048576:.2f} → {after / 1048576:.2f} MiB")


if __name__ == "__main__":
    main()
