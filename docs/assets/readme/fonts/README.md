# 手写字体来源与许可

旧版 README 的手绘图与项目宣传页共用这两款字体。当前 README 使用产品截图。这里保留宣传页生成字体子集所需的原始文件信息和许可。

## Excalifont

- 官方介绍：[Excalifont](https://plus.excalidraw.com/excalifont)
- 原始文件：[Excalifont-Regular.woff2](https://excalidraw.nyc3.cdn.digitaloceanspaces.com/fonts/Excalifont-Regular.woff2)
- SHA-256：`ee41ec4c06bfa0728665499de6f4b4019e7953119ab20b5aeb5917f1609c3b2a`
- 许可：[SIL Open Font License 1.1](./OFL-Excalifont.txt)

## 中文回退

- 字体来源：[LXGW / kose-font，v3.126](https://github.com/lxgw/kose-font/releases/tag/v3.126)
- 原始文件：[Xiaolai-Regular.ttf](https://github.com/lxgw/kose-font/releases/download/v3.126/Xiaolai-Regular.ttf)
- SHA-256：`e2f68daf0e72777a8cf58bc83de1b98634b251e537ddbfca24b0ae50d1802da2`
- 许可：[SIL Open Font License 1.1](./OFL-Xiaolai.txt)。
- Excalidraw 参考：[回退配置](https://github.com/excalidraw/excalidraw/blob/master/packages/common/src/constants.ts)、[中文字库](https://github.com/excalidraw/excalidraw/tree/master/packages/excalidraw/fonts/Xiaolai)。这里使用同源完整字库生成子集，并非复制其分片文件。

## 宣传页字体

用[字体子集脚本](../../../../scripts/fonts/subset-homepage-fonts.py)处理上述原始文件。安装要求和输出文件见[随应用分发的字体与图标许可](../../../../public/licenses/README.md)。
