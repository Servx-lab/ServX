# Auto-Medic Showcase

**Files:** in `apps/web/src/features/auth/landing/showcases/`. `AutoMedicShowcase.tsx` steps through one incident; `AutoMedicPipelineUI.tsx` draws the panel.

## Sequence
Healthy (4 s) → corrupted (3 s) → resolving, the cursor moves to Deploy (1.5 s) → healing (2.5 s) → next of four incidents.

## 3D model
The faceted solid from the original scene. It turns red, buckles, shakes and splits along its twenty faces while the incident is open. When the fix ships, teal rises through it from the bottom and it closes up.

## Shared behaviour
See [the landing page](../../web/auth/landing.md) for how showcases are framed, played, paused and tied to their 3D model.
