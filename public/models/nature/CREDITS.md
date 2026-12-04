# 植被与岩石模型来源

本目录下的 `.glb` 模型来自 **Quaternius Ultimate Nature Pack**。

- 作者：Quaternius
- 许可证：CC0-1.0（公共领域，可商用、可修改、无需署名）
- 源地址：https://quaternius.com/packs/ultimatenature.html
- 使用的镜像：https://github.com/trebeljahr/quaternius-showcase

包含模型：PineTree_1/2/3、CommonTree_1/2、Bush_1/2、Rock_1、Rock_Moss_1、Grass。

加载管线见 `src/assets/nature.ts`：读取 glTF 后把材质颜色烘焙成顶点色，
合并为单一几何，再按目标高度缩放；模型缺失时自动回退到程序化几何。
