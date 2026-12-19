# 生肖角色 3D 资产 · v0.1

来源：全部由本仓库的两个脚本在本机 Blender 5.3 中程序化生成，造型与设定为原创，不包含任何第三方游戏素材。

## 交付

- `laodun/laodun.blend`、`laodun/laodun.glb` — 丑牛·老墩（守夜更夫，铜锣/更槌）
- `huniu/huniu.blend`、`huniu/huniu.glb` — 寅虎·虎妞（老板娘，酒壶/算盘/虎纹围裙）
- `houqi/houqi.blend`、`houqi/houqi.glb` — 申猴·猴七（跑堂，托盘酒碗/红腰带/长尾）
- `previews/<id>_transparent.png` — 768×960 透明底主视觉
- `previews/<id>_{front,threeq,side,back}.png` — 384×480 四向转视
- `previews/<id>_six_states_sheet.png` — 六态对照
- `previews/laodun_breakdown_contact_sheet.png` / `laodun_breakdown_2s.mp4` — 老墩破功样片
- 同时已写入 `games/assets/characters/<id>/...` 的 138 张 384×480 透明 WebP 序列帧（六态、受罚 intro+loop、3 个招牌动作），完全符合 `games/assets/characters/manifest.json` 路径模板。

## 重新生成

```bash
# 1) 生成三个角色 .blend/.glb 和主视觉/四向图（本机 Blender 5.3）
/Applications/Blender.app/Contents/MacOS/Blender -b -P games/assets/characters3d/scripts/build_characters.py

# 2) 用 pose_library.py 的表演曲线渲染 138 张 WebP
/Applications/Blender.app/Contents/MacOS/Blender -b -P games/assets/characters3d/scripts/render_animation_frames.py
```

也可用环境变量只跑某个角色/状态：

```bash
ZODIAC_TARGET=laodun ZODIAC_ONLY=breakdown,idle blender -b -P games/assets/characters3d/scripts/render_animation_frames.py
```

## 现版本性能与限制

- 每角色三角面约 5.4–7.4 万；当前是产线首版，正式上线前需要减面到 1.5–2.5 万并烘焙贴图。
- 动画为程序化“部位表演层”（根位移、躯干转折、头颈/眼眉/嘴、手臂与道具姿态、冷汗/惊雷道具），`.blend` 尚未做蒙皮骨架权重；当前可直接作为预渲染序列帧与 GLB 原型使用。
- 最高优先级表演样片为老墩 `breakdown` 10 帧：梗住→头顶惊雷/冷汗→手臂乱挥、眼珠乱飘、铜锣抖动→塌肩摊手认栽。
