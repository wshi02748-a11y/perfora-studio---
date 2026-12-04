# 孔序 Perfora Studio v2.12.0 · 圆花纹样

孔序是一款完全离线的参数化孔板编辑器。本版本把重复圆形几何花窗重绘为真正可校验、可导出的毫米孔洞几何，并新增可编辑的尖瓣孔形。

![圆花纹样](media/circular-rosette-pattern.png)

## 本次更新

### 圆花纹样

- 大型主花按等边三角网格交错重复；
- 相邻行自动错开半个中心距；
- 主花瓣数量可调 8–20 瓣；
- 花瓣环数可调 1–3 层；
- 主花之间可生成小型连接花；
- 每个尖瓣自动沿花心径向旋转；
- 支持主花间距、连接花比例、整体偏移和旋转。

### 尖瓣孔形

- 新增正式内置「尖瓣」；
- 可在路径编辑器中继续修改；
- 可作为形状渐变的起始或目标图案；
- 支持实际多边形净距计算；
- SVG 导出为闭合多边形；
- DXF 导出为 `HOLES` 图层中的闭合 `LWPOLYLINE`。

### 几何与安全

- 圆花纹样不是背景贴图，主画布、净距校验、开孔率、SVG 和 DXF 共用同一份毫米几何；
- 花瓣发生实际轮廓冲突时会标红并禁止导出；
- 参考图配色只用于构图参考，不进入切割文件；
- 内置样件仍然只保留「青色蜂窝」和「金色 Z 形渐变」两个；
- 所有计算继续在本机完成，不需要账号、后端或上传图纸。

## 下载选择

- `PerforaStudio-2.12.0-win-x64.exe`：Windows x64 桌面版；
- `Perfora-2.12.0.html`：Chrome / Edge 可直接打开的离线单文件；
- `PerforaStudio-2.12.0-release.zip`：EXE、HTML、文档和许可证合集；
- `PerforaStudio-2.12.0-sharwe-source.zip`：2.12.0 源码归档；
- `SHA256SUMS-2.12.0.txt`：下载文件 SHA-256 校验值。

Windows 桌面版需要 .NET Framework 4.6.2 或更高版本，以及 x64 Microsoft Edge WebView2 Runtime。

## 验证结果

- 几何自动测试：29/29 通过；
- 浏览器完整回归测试通过；
- SVG 与 DXF 使用独立解析器复核；
- Windows x64 EXE 启动烟雾测试通过。

## 校验下载

PowerShell：

```powershell
Get-FileHash .\PerforaStudio-2.12.0-win-x64.exe -Algorithm SHA256
```

将结果与 `SHA256SUMS-2.12.0.txt` 对照。实际加工前仍建议在独立 CAD 查看器中复核板宽、板高、孔径、中心距和工艺净距。

## 授权

Copyright (c) 2026 sharwe。项目原创部分使用 ISC 许可证，允许商用、修改和再分发；分发时须保留版权及许可声明。第三方组件见 `THIRD_PARTY_NOTICES.md`。
