# Design decisions

The choices that shape the landing page, what else was possible and what each one costs.

## 1. Restore the demos instead of designing new ones

**Chosen:** port the seven originals and change only what was broken.

**Instead of:** screenshots, video, or new demos.

**Why:** they are the most convincing thing on the page and represent weeks of work. A visitor sees the product being used, not described.

**Cost:** they show the console as it looked in summer 2026. When the console changes, someone has to update them by hand.

## 2. Make every model break

**Chosen:** all models share one set of states (`heat`, `shatter`, `heal`, …) and are made of separate pieces.

**Instead of:** one good model repeated, or decorative shapes.

**Why:** Auto-Medic worked because the movement *meant* something. Decorative 3D would have looked similar and said nothing.

**Cost:** pieces must be closed solids, because their insides are visible. That adds triangles.

## 3. Write the 3D engine

| Option | Download (gzipped) | Fits "without delay" | Shared breaking effect |
|---|---:|---|---|
| Spline | 581 KB runtime + about 0.5 MB a scene | No | Only as authored in each file |
| three.js + React Three Fiber | From 171 KB for three.js alone, plus Fiber, helpers and models | Partly | Custom shaders needed anyway |
| Pre-rendered video | Several files, usually megabytes | No | Cannot react to a visitor |
| CSS 3D | Almost nothing | Yes | Not with this lighting |
| **Own WebGL2 engine** | **12.6 KB, models included** | **Yes** | **Yes** |

**Why:** the page needs one material, one light, one camera and no loaders. Most of a general library would be unused, and the breaking effect needed custom shaders in every option.

**Cost:** this is the biggest trade-off on the page. The team owns about 1,370 lines of graphics code, and changing a model takes programming, not a design tool. If the page later needs imported models, characters or physics, three.js is the better base.

## 4. One canvas

**Instead of:** one canvas per section.

**Why:** browsers limit the number of WebGL contexts, and separate ones cannot share anything. With one, lighting also stays consistent between sections.

**Cost:** models are always behind the page's content and cannot be placed between two elements.

## 5. Generated lighting

**Instead of:** an HDR photograph.

**Why:** the photograph was a download from someone else's server. The generated studio can also change between day and night, and turn red with the model.

**Cost:** reflections are simpler than a photograph's.

## 6. One tone at a time

**Instead of:** each section having its own background.

**Why:** the canvas is fixed and transparent, so it needs one ground. Fading the entire window also feels like a change of light, and text always has its designed contrast.

**Cost:** during the fade of 0.7 seconds, two sections can briefly share a tone made for one of them.

## 7. A split hero with something to press

**Instead of:** the centred hero most developer tools use.

**Why:** ServX's promise is an off switch. Letting visitors use one explains it faster than a sentence.

**Cost:** the hero carries more than usual. Headline and main button therefore come first in reading order, and work without the rack.

## 8. Sections that snap

**Chosen:** from 1,024 × 600 px every section fills one window, and each swipe goes to the next. This replaces the earlier decision to leave scrolling alone.

**Instead of:** free scrolling, or a smooth-scroll library.

**Why:** sections were 1.2 to 3 windows tall, so no scroll position showed a whole one, and demos stopped halfway through their entrance. The browser still does the scrolling, so keys, touch and the scrollbar work as usual. Only wheel events are handled by the page.

**Cost:** a hard swipe no longer crosses several sections; the dock does that. Demos are smaller in low windows. Everything added to a section has to fit in 600 px of height.

## 9. A pause button on every demo

**Instead of:** relying on the reduced-motion setting.

**Why:** the accessibility guideline asks for a control on the page. Many people who are distracted by movement have never found the system setting.

**Cost:** one more button in each section.

## 10. Phones pan instead of shrinking

**Instead of:** rebuilding seven demos for small screens, or shrinking them until the text is unreadable.

**Why:** the view follows the cursor, so the part that matters is on screen.

**Cost:** a phone never shows a whole demo at once.

## 11. Leaving out customer logos and numbers

Pages like this usually have them. ServX has none to show yet, and `PRODUCT.md` forbids inventing them. The space goes to the public source code and licence, which are true and can be checked.

## If the brief changes

| If… | Reconsider |
|---|---|
| Designers should change models without code | Decision 3: three.js with `.glb` files |
| The console changes often | Decision 1: demos that reuse real console components |
| Most visitors turn out to be on phones | Decision 10: demos made for phones |
| There are real customers | Decision 11 |
