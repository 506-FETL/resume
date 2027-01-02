# 变换和弹簧

示例解释运动原理。实现时复用项目预设，装饰性跟随不能影响输入和拖动精度。

## Transforms

- **`translateY(100%)` moves an element by its own height**, whatever that is. It's how Sonner positions toasts and how Vaul hides the drawer before animating it in. Prefer percentages over hardcoded pixels.
- **`scale()` scales children too**, unlike `width`/`height`. On a button press the label and icon come along, which is what makes it read as a physical press.
- **`transform-origin`** is the anchor every transform runs from. The default is center. Set it to where the trigger is.

## Springs

Springs simulate physics, so they have no fixed duration and settle on their parameters. They also keep their velocity when interrupted: click an expanded item, press Escape right away, and it turns around from where it is.

## Entering and exiting a list

When items enter and leave a list, the opacity change has to work with the height animation. There's no formula for that pair. Adjust until it feels right, then look again the next day.
