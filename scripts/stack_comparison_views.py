"""Rearrange the existing comparison excerpts; retain every frame and camera."""
import argparse
from pathlib import Path
import subprocess

SITE = Path(__file__).resolve().parents[1]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--ffmpeg', default='ffmpeg')
    parser.add_argument('--tasks', nargs='+', choices=['cable', 'charger', 'block'],
                        default=['cable', 'charger', 'block'])
    args = parser.parse_args()
    folder = SITE / 'assets/videos/multiview'
    layouts = {'cable': (640, 360, 2), 'charger': (384, 216, 3), 'block': (640, 360, 3)}
    for task in args.tasks:
        width, height, count = layouts[task]
        branches = ''.join(f'[v{i}]' for i in range(count))
        filters = [f'[0:v]split={count}{branches}']
        for i in range(count):
            pad = f',pad={width}:{height + 8}:0:0:white' if i < count - 1 else ''
            filters.append(f'[v{i}]crop={width}:{height}:{width * i}:0{pad}[row{i}]')
        filters.append(''.join(f'[row{i}]' for i in range(count)) + f'vstack=inputs={count}[out]')
        for method in ('sft', 'rlt', 'sight-rlt'):
            source = folder / f'{task}-{method}-display.mp4'
            target = folder / f'{task}-{method}-vertical.mp4'
            subprocess.run([
                args.ffmpeg, '-hide_banner', '-loglevel', 'error', '-y', '-i', str(source),
                '-filter_complex',
                ';'.join(filters),
                '-map', '[out]', '-an', '-map_metadata', '-1', '-map_chapters', '-1',
                '-c:v', 'libx264', '-preset', 'slow', '-crf', '20', '-threads', '2',
                '-filter_complex_threads', '2', '-pix_fmt', 'yuv420p',
                '-movflags', '+faststart', str(target),
            ], check=True)
            subprocess.run([
                args.ffmpeg, '-hide_banner', '-loglevel', 'error', '-y', '-i', str(target),
                '-frames:v', '1', str(target.with_suffix('.webp')),
            ], check=True)
            print(target.name, target.stat().st_size, flush=True)


if __name__ == '__main__':
    main()
