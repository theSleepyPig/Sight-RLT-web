# Sight-RLT

Official project website for **Sight-RLT — Control-Oriented RL Tokens from Vision-Language-Action Models**.

The website presents the method, ManiSkill-Fine benchmark, real-world robot demonstrations, evaluation results, and analysis.

[Paper](https://arxiv.org/abs/2612.07033) · [Code](https://github.com/theSleepyPig/Sight-RLT)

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

## Citing

```bibtex
@misc{huang2026sightrltcontrolorientedrltokens,
  title={Sight-RLT: Control-Oriented RL Tokens from Vision-Language-Action Models},
  author={Zixuan Huang and Yanxiang Ma and Jianyuan Guo and Jiaqi Liu and Leyang Wang and Jiahang Bai and Ze Chen and Kaixin Liu and Erjin Zhou and Chang Xu},
  year={2026},
  eprint={2612.07033},
  archivePrefix={arXiv},
  primaryClass={cs.RO},
  url={https://arxiv.org/abs/2612.07033},
}
```
