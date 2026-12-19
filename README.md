# SAIG 2026 · 第 16 题 · 豚豚性格和豚豚日记

选手 37 · [在线体验](https://fuyoupeng-p16.onrender.com/) · [演示录屏](https://github.com/fuyoupeng2007/SAIG-2026-P16-Tuntun-Diary/releases/download/p16-v1/P16.mp4)

先切换温柔、爽快和严谨三种性格，再选择现场商量一单，完成协商、交付和互评。点开日记中的事实核对原始记录，比较不同口吻，最后保存精简手记或逐条回放。演练仅使用虚构人物和模拟积分。豚豚形象仅用于本题，不得商用。

在根目录执行 `docker build -t tuntun16 .` 和 `docker run --rm -p 8080:8080 tuntun16`，打开 http://localhost:8080/ 。前端入口 frontend/Demo16.tsx，后端 backend/main.py，部署入口 site16.py。各访客独立演练，服务重启后可能重置。
