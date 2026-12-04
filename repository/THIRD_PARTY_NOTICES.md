# 第三方组件

根目录的 ISC 许可证适用于 sharwe 的原创代码、图标和内置预设参数，不替代第三方组件的许可证。

| 分发位置 | 组件 | 随附声明 |
| --- | --- | --- |
| 网页及桌面内嵌网页 | React、React DOM、Scheduler | [React](licenses/react.txt)、[React DOM](licenses/react-dom.txt)、[Scheduler](licenses/scheduler.txt) |
| SVG/DXF 编辑器的 DXF 输出 | dxf-writer | [MIT 许可证和原作者署名](licenses/dxf-writer.txt) |
| Windows 桌面壳 | Microsoft.Web.WebView2 SDK 1.0.2903.40（Core、WinForms、x64 Loader） | [LICENSE](licenses/WebView2-LICENSE.txt)、[NOTICE](licenses/WebView2-NOTICE.txt) |

网页的独立 HTML 包含项目及其运行时依赖的许可文本。桌面 EXE 嵌入同一 HTML 以及 SDK 的声明；启动后 SDK 声明可在 `%LOCALAPPDATA%\PerforaStudio\app\2.12.0\` 查看。系统 WebView2 Runtime 不随本项目分发。

开发和测试工具（包括 Vite、TypeScript、Playwright、dxf-parser、dxf-viewer）不打包到独立编辑器。具体 npm 版本见 `package-lock.json`，各工具保留其自身许可证。
