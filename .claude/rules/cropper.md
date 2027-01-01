---
paths:
  - 'components/kun/cropper/**'
  - 'components/edit/create/BannerImage.tsx'
  - 'components/edit/rewrite/RewriteGameBanner.tsx'
  - 'components/edit/components/ScreenshotPicker.tsx'
  - 'app/api/edit/_upload.ts'
---

# 封面编辑：裁剪与打码

调用方是建档的 `components/edit/create/BannerImage.tsx`、换封面的 `components/edit/rewrite/RewriteGameBanner.tsx`，以及添加游戏截图的 `components/edit/components/ScreenshotPicker.tsx`（见 `game-info-modules.md`）。封面在服务端怎样编码、存放与回收见 `images.md`；用户头像的裁剪是另一套（`components/settings/user/AvatarCropModal.tsx`），不归这里管。

## 只有一个提交出口

- 裁剪弹窗的「裁剪图片」调 `onComplete({ cropped, original })`，两个字段都必填，由 `render.ts` 的 `renderEditResult` 从同一个 `source.drawable` 画出。
- 调用方成对写入：
  - `BannerImage` 有两个 localforage 键，写了一半就两个都删、抛错，弹窗提示并留着。
  - `RewriteGameBanner` 只持有一份 `KunImageEditResult`，请求恒带 `imageOriginal`。
  - `ScreenshotPicker` 只取 `cropped`，成对给出的原图不用。
- 选框的比例由 `aspect` 定：封面固定 16:9；截图传 `'free'`，不限比例，选框从整张图起，不动它就是不裁。导出尺寸仍由同一份 `BANNER_EDIT_LIMITS` 封顶。
- 建档页的游戏截图不经弹窗：`components/edit/create/GameScreenshots.tsx` 把 `KunImageUploader` 选到的图交给 `render.ts` 的 `renderWholeImage`，产物与弹窗里不动「不限比例」的选框得到的 `cropped` 相同（同一个尺寸上限与编码阶梯），不画原图。
- 打码弹窗的「完成」只把工作画布回灌为会话的新源（id 不变），不通知调用方。不要再给它加向外提交的回调：中间步骤就提交，封面与原图会不成对。
- 裁剪在途时选框、缩放、旋转与打码入口都锁住。

## 选图的入口（`KunImageUploader.tsx`）

- 点击、拖放、粘贴三条路汇到同一个 `handleFileSelect`。虚线框整个是一个原生 `<button>`，点它（键盘是 Enter / 空格）打开文件选择框，里面不另放「选择文件」按钮；文件输入框是它的兄弟节点，不写进按钮里。
- 粘贴只在鼠标悬停在虚线框上时收。判据是事件到来时的 `:hover`，不另记悬停状态；监听在 `document` 的捕获阶段，收下图片时拦住事件（焦点在简介的可视化编辑器里时它也收粘贴的图片），理由在组件的注释里。简介编辑器工具栏的「上传图片」按钮不接悬停粘贴，是裁定。
- 剪贴板里没有图片时不拦事件；焦点在输入框或编辑器里的不提示，那是给它的文字。

## 编辑状态按图片源存活

- 每选一次文件，`loadEditSource` 先 `decode()` 再分配新 id，`KunImageCropperModal` 按 `key={source.id}` 重建，缩放与旋转随之复位。
- 选框只有一份 `PercentCrop`，从 natural 初始化。
- 打码的有状态部分在 `ModalContent` 里面，关弹窗即丢弃。

## 尺寸只从 natural 与预算推出（`geometry.ts`）

- 导出尺寸只由图片的 natural 尺寸与 `BANNER_EDIT_LIMITS` 决定：封面封顶 1920×1080，原图长边 3840，打码工作画布长边 3840 且面积不超过 4096²（iOS Safari 的 canvas 上限）。用例在 `components/kun/cropper/__tests__/geometry.test.ts`。
- 签名里不收显示尺寸与 devicePixelRatio。不要从 DOM 测量（容器宽度、`img.width`、`getBoundingClientRect`）推导导出尺寸或画布后备存储尺寸；只有指针坐标与笔宽换算（`toBackingPoint` / `brushToBacking`）读显示框。
- `BANNER_EDIT_LIMITS` 是客户端预算，不与 `app/api/edit/_upload.ts` 共享常量。原图的长边两边都是 3840；封面客户端送到 1920×1080，服务端再缩到 1280×720（弹窗文案写后者）。不要把客户端也降到 1280：在浏览器里先缩一次画质更低，量过的数写在 `BANNER_PLAN` 旁边。

## 打码与编码

- 打码按块大小从底图预生成像素化层，每个指针事件只描一段。不要改回每次移动整帧 `putImageData`（3840×2160 下每次拷贝 31.6 MB）。
- 封面与原图走同一条有损编码阶梯 0.85 → 0.7，各封顶 4 MB，仍超过就整次不提交。两张合起来至多约 8 MB，在 proxy 的 10 MiB 截断以内。
- 格式是 webp，浏览器不出 webp 时（Safari 与 iOS 上的所有浏览器会静默交出 PNG）用 jpeg。支持与否只在 1×1 画布上探测一次，不要改回拿全尺寸编码结果的类型来判断：那样在 Safari 上每次都白编一张 3840 级的 PNG。
