# 孔序 · Perfora Studio

**sharwe 的离线参数化孔板编辑器。** 在画布上放置点、线或曲线控制孔径，用闭合子路径绘制孔形，并导出实际毫米尺寸的 SVG / DXF。设计在本机计算，不需要账号或后端。

## 操作演示

![孔序操作演示：从青色蜂窝切换至金色 Z 形渐变，将第一条线的目标孔径由 2 mm 调到 4 mm，再打开 SVG / DXF 导出菜单。](docs/media/workflow.gif)

1. 选左侧预设，观察板上的排列、孔数、开孔率和净距。
2. 在「金色 Z 形渐变」中选中第一条线控制器，把目标孔径从 **2 mm** 改成 **4 mm**，查看它附近的孔如何变化。
3. 确认净距合格后，点右上角 **导出 → SVG**；要交给 CAD 软件则选 **DXF**。

## 使用

- **Windows x64**：打开发布附件 `PerforaStudio-2.6.1-win-x64.exe`。需要 .NET Framework 4.6.2 或更高版本及 x64 Microsoft Edge WebView2 Runtime。无需另带 HTML。
- **离线网页**：用桌面 Chrome 或 Edge 打开 `Perfora.html`。浏览器版与桌面版的草稿独立保存。
- **第一张图纸**：从「内置样件」选择「青色蜂窝」或「金色 Z 形渐变」，修改板宽、板高或间距；确认孔数和净距无误后，在右上角导出。无有效孔或存在冲突时不能导出。实际加工前请在 CAD 中复核单位、尺寸及工艺要求。

更多操作见[中文使用指南](docs/使用指南.md)。

## 从源码构建

使用 Node.js 24 和 npm，在仓库根目录执行：

```sh
npm ci
npm test
npm run build
```

`dist/Perfora.html` 是离线单文件，`dist/index.html` 用于静态部署。开发时运行 `npm run dev`。浏览器回归测试：先 `npx playwright install chromium`（或将 `CHROME_PATH` 指向已安装的 Chrome），再 `npm run test:browser`。

**Windows 桌面版**：完成上述网页构建后，在 64 位 Windows 的 PowerShell 中运行：

```powershell
.\desktop\build-windows.ps1
```

脚本从 NuGet 获取固定版本的 WebView2 SDK，校验 SHA-256，然后调用系统 .NET Framework 的 C# 编译器，在 `release/` 生成 EXE、HTML 和对应校验值。支持 `-SdkPackage <本地 nupkg 路径>` 离线复用已下载的 SDK；网页依赖仍需提前准备。

## 目录

`src/` 是网页和几何模块，`desktop/` 是 Windows 桌面壳，`tests/` 是几何、文件格式与界面回归测试。`tests/editor-fixtures.json` 仅用于测试，不是内置预设。`licenses/` 保存第三方声明。

## 特别鸣谢

特别感谢 **miyashiro（[@obladi-bit](https://github.com/obladi-bit)）**。没有你，我不会选择把孔序开源。

—— sharwe

## 授权

Copyright (c) 2026 **sharwe**。项目原创部分采用 [ISC 许可证](LICENSE)，允许商用、修改和再分发，包括用于闭源产品；分发副本时须保留版权及许可声明。第三方组件见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
