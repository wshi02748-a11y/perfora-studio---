# GitHub 上传说明 · 2.12.0

## 仓库信息

推荐仓库名称：

```text
perfora-studio
```

推荐显示名称：

```text
孔序 · Perfora Studio
```

推荐 Description：

```text
离线参数化孔板编辑器：支持渐变孔径、异形孔、12 种排列、自定义边界／禁孔区域，并导出毫米级 SVG 与 DXF。
```

许可证：

```text
ISC License
```

默认分支建议：

```text
main
```

发布标签：

```text
v2.12.0
```

Release 标题：

```text
孔序 Perfora Studio v2.12.0 · 圆花纹样
```

哈希算法：

```text
SHA-256
```

## 上传源码

`repository/` 目录中的内容应放在 GitHub 仓库根目录，不要把 `repository` 文件夹本身再套一层上传。

如果使用 Git：

```sh
git init
git add .
git commit -m "Release Perfora Studio 2.12.0"
git branch -M main
git remote add origin <你的 GitHub 仓库地址>
git push -u origin main
git tag -a v2.12.0 -m "Perfora Studio 2.12.0"
git push origin v2.12.0
```

当前工作区可能已经初始化 Git；如已有远程地址，不要重复执行 `git init` 或 `git remote add origin`。

## 创建 Release

1. 在 GitHub 仓库打开 **Releases → Draft a new release**。
2. 选择标签 `v2.12.0`。
3. 标题使用「孔序 Perfora Studio v2.12.0 · 圆花纹样」。
4. 将 `GITHUB-RELEASE-2.12.0.md` 的正文复制到 Release 描述。
5. 上传 `release-assets/` 中的发布文件。
6. 不要把 `孔序.exe` 和 `孔序-2.12.0.exe` 同时作为必须下载项；GitHub Release 优先使用英文标准文件名，避免部分浏览器对中文附件名编码不一致。

建议上传：

```text
PerforaStudio-2.12.0-win-x64.exe
Perfora-2.12.0.html
PerforaStudio-2.12.0-release.zip
PerforaStudio-2.12.0-sharwe-source.zip
Perfora-circular-rosette-pattern.png
SHA256SUMS-2.12.0.txt
```

## 发布前检查

- [ ] README 中的图片能在 GitHub 正常显示；
- [ ] LICENSE 显示为 ISC；
- [ ] 特别鸣谢信息正确；
- [ ] `npm ci` 可以完成；
- [ ] `npm test` 为 29/29 通过；
- [ ] `npm run build` 通过；
- [ ] EXE 能启动；
- [ ] HTML 能离线打开；
- [ ] SHA-256 与附件一致；
- [ ] Release 没有包含私钥、浏览器资料、真实生产图纸或本机临时文件；
- [ ] 仓库根目录没有 `node_modules`、`dist`、`release`、`outputs`、`.build` 或 `work`。
