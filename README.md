# Sight-RLT

Official project website for **Sight-RLT — Control-Oriented RL Tokens from Vision-Language-Action Models**.

The website presents the method, ManiSkill-Fine benchmark, real-world robot demonstrations, evaluation results, and analysis.

Paper, research code, and citation information are coming soon.

## Local preview

From this directory, run with Python 3:

```bash
python3 preview.py
```

Open http://127.0.0.1:8765/ in your browser. Press Ctrl+C in the terminal to stop the server. To use another port:

```bash
python3 preview.py --port 8766
```

The preview server binds to localhost. When running on a remote machine, forward the selected port to your computer. Serve the site over HTTP so that the result tables can load their JSON data.

## Website files

- `index.html` contains the page content and links.
- `styles.css` defines the layout and appearance.
- `app.js` handles result tables, navigation, and video playback.
- `assets/` contains figures, videos, and video posters.
- `data/results.json` contains the displayed benchmark and ablation results.
- `data/videos.json` and `data/all-eval.json` define the real-world video selections and evaluation overviews.
- `preview.py` provides the local preview server.

Edit the files directly and refresh the local preview. Keep the summary values in `index.html` consistent with `data/results.json` when updating results.

## GitHub Pages

The site uses HTML, CSS, JavaScript, and local media assets. It is ready to serve directly from the repository root.

In **Settings → Pages**, select **Deploy from a branch**, choose **main** and **/ (root)**, and save. Keep `.nojekyll` in the repository root.

## Acknowledgment

The page layout was inspired by the [ScaleVLA project website](https://galaxygeneralrobotics.github.io/scalevla/).
