# 习思想 · 12天冲刺

习近平新时代中国特色社会主义思想概论期末冲刺学习软件：**知识卡 + 选择/填空即时反馈 + 题卡双向索引 + 错题回炉 + 真题模考**，按 12 天间隔复习计划组织。

单文件、完全离线、无后端、无外部 CDN。

![首页](docs/screenshot.png)

## 在线使用

<https://ellelkktrraaa.github.io/xithought-12day/>

如果刚部署完，GitHub Pages 可能需要 1—2 分钟构建；刷新页面即可。

## 在 Ubuntu 上使用

### 方式一：直接打开单文件（离线）

```bash
git clone https://github.com/ellelkktrraaa/xithought-12day.git
cd xithought-12day
xdg-open index.html
```

也可以用 Firefox / Chrome 直接打开 `index.html`。应用是单文件，首次打开后即使断网也能继续用。

### 方式二：本地 HTTP 服务（推荐）

有些浏览器对 `file://` 下的 `localStorage` 限制较严，用本地 HTTP 更稳妥：

```bash
git clone https://github.com/ellelkktrraaa/xithought-12day.git
cd xithought-12day
./serve.sh
# 浏览器打开 http://localhost:8000
```

或者不用脚本：

```bash
python3 -m http.server 8000 --bind 127.0.0.1
```

如果想让同一局域网里的手机访问，可这样启动：

```bash
HOST=0.0.0.0 ./serve.sh
```

### 方式三：下载离线压缩包

在仓库的 [Releases](https://github.com/ellelkktrraaa/xithought-12day/releases/latest) 页面下载 `xithought-12day-offline.zip`，解压后直接打开 `index.html`。

## 内容

- **77 张知识卡**：覆盖导论至第十七章高频考点。
- **154 道题**：2024 年真题 28 题、2025 年真题 31 题，另加 95 道补充练习题。
- **103 个知识填空**。
- **2 套全真模考**：2025 春卷完整 31 题、100 分；2024 春卷按图片可确认部分 28 题、94 分。

## 功能

- **间隔重复**：按 10 分钟 → 1 天 → 3 天 → 7 天 → 15 天 → 30 天安排下次复习；答错回到 10 分钟后再看。
- **主动回忆**：先看问题和提示，再翻面核对要点，按「还不熟 / 有点难 / 已掌握」自评。
- **即时反馈**：单选题点选即判；多选题提交后判分；知识填空即时给出对错、正确答案和记忆线索。
- **双向索引**：知识卡 → 关联题目；题目反馈 → 回看知识卡；填空反馈同时给出关联题目和知识卡。
- **错题回炉**：选择题、填空题答错自动进入错题本；重做答对后标记为已订正。
- **全真模考**：客观题自动判分，主观题对照参考答案后 0—满分自评，错题自动进入错题本。
- **本地保存**：学习进度保存在浏览器 `localStorage`；不上传、不需要账号。换浏览器或清理站点数据不会同步进度。

## 12 天怎么用

1. 每天先打开「今日」，清掉「到期复习」，再学「今日新学」。
2. 卡片先回忆再翻面，不要直接看答案。
3. 新学后马上做关联的选择题和填空题。
4. 错题当天重做，隔天再到「题库 → 错题」回炉。
5. 第 10—12 天做整卷模考；主观题先自己写关键词，再对照参考答案自评。
6. 考前一天只看到期卡片、错题和两套卷子的错题，不再开新题海。

首次打开会以当天为 Day 1、12 天后为考试日；「计划」页可以修改开始日期、考试日期和当前学习日。

## 仓库结构

```text
.
├── index.html                 # 构建产物，单文件离线应用
├── src/
│   ├── index.html             # 页面骨架
│   ├── style.css              # 样式
│   ├── app.js                 # 应用逻辑
│   └── data/                  # 知识卡、题库、12 天计划、试卷配置
├── build.py                   # 把 src/ 内联成 index.html
├── validate-data.mjs          # 数据完整性校验
├── validate-plan-exams.mjs    # 计划与试卷覆盖校验
├── serve.sh                   # Ubuntu 本地启动脚本
└── docs/screenshot.png
```

## 修改与重新构建

只依赖 Python 3 和 Node.js，无需 `pip install` 或 `npm install`。

```bash
# 重新生成 index.html
python3 build.py

# 校验数据
node validate-data.mjs
node validate-plan-exams.mjs
```

仓库文本文件统一使用 **UTF-8、LF 换行**；`serve.sh` 已设置可执行位。

## 说明

- 2024 年春卷图片缺「多选题第 3—5 题」，因此 2024 年模考按可确认部分计 **94 分**，页面中已标注。
- 2025 年春卷完整，满分 100 分。
- 补充题参考公开网络题库与教材表述整理，不属官方真题，仅用于巩固练习；如与课堂课件冲突，以任课老师要求为准。
- 真题内容来自用户提供的 2024/2025 年试卷图片，仅供个人学习使用；版权归原考试单位与原作者。
