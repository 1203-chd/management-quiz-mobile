# 管理学刷题

移动端优先的管理学选择题离线练习应用，包含 220 道单项选择题和 56 道多项选择题。

## 在线使用

在 iPhone、iPad、Android 或电脑浏览器中打开：

**https://1203-chd.github.io/management-quiz-mobile/**

推荐使用 Safari、Chrome、Edge 或 Firefox。在线版无需安装，直接打开链接即可使用。

## 功能

- 逐题作答，即时显示回答正确或错误
- 展示用户选择与正确答案
- 多选题全部选对才判对
- 答错自动加入错题集，同一题不会重复添加
- 错题集展示题干、全部选项、正确答案与用户错选
- 支持错题重做、删除单题、撤销删除、清空错题集
- 答题卡显示作答状态并支持点击跳转
- 使用浏览器 `localStorage` 保存进度，刷新或重新打开后恢复
- 手机竖屏、横屏与电脑宽屏响应式适配
- 无后端、无框架、无构建步骤、无第三方运行时依赖

## 数据说明

题目来自用户提供的管理学练习题库；数据位于 `data/questions.js`，由原始文档在维护时转换得到，运行时不读取 Word 文件，也不向任何服务器上传作答数据。

作答记录只保存在当前浏览器中。清理浏览器网站数据、更换设备或更换浏览器后，进度不会自动迁移。

## 文件结构

```text
.
├── index.html
├── styles.css
├── app.js
├── favicon.svg
└── data/
    └── questions.js
```

`data/questions.js` 中的每道题包含 `id`、`kind`、`stem`、`options` 和 `answer` 等字段。修改题目时请保持 `window.MANAGEMENT_QUESTIONS = Object.freeze([...]);` 外层结构，并确保题目标识唯一、答案字母与选项对应。
