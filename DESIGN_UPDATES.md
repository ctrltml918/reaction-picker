# Reaction Picker UI Design Updates

This document outlines the design improvements applied to the Reaction Picker application.

## Overview

The UI redesign focuses on enhancing user experience through improved visual hierarchy, micro-interactions, and consistent design language while maintaining the clean, minimal aesthetic.

## Design Principles

1. **Subtle Animations** - 120-200ms transitions using `cubic-bezier(0.4, 0, 0.2, 1)`
2. **Material-inspired Depth** - Elevation shadows on hover
3. **Fluent-inspired Focus** - Dual focus ring for keyboard users
4. **Dark Theme Optimized** - Good contrast ratios in both themes

## Component Updates

### 1. Command Bar (`<header class="command-row">`)

#### Visual Changes
- Added subtle gradient overlay on the bar background
- Enhanced app branding with hover effects
- Improved button grouping and spacing

#### Interaction Enhancements
```css
/* Gradient overlay on hover */
.command-row:hover {
  background: linear-gradient(90deg, var(--surface-layer) 0%, transparent 5%);
}

/* App brand hover effect */
.command-brand:hover {
  color: var(--accent);
  transform: translateY(-1px);
}

/* App glyph with drop shadow */
.app-glyph {
  filter: drop-shadow(0 2px 4px rgba(0,0,0,0.2));
  transition: transform 150ms ease, filter 150ms ease;
}

.command-row:hover .app-glyph {
  transform: scale(1.05);
  filter: drop-shadow(0 2px 6px rgba(0,0,0,0.3));
}
```

### 2. Grid & Reaction Tiles (`.tile`)

#### Visual Changes
- Added lift animation on hover (translateY -2px)
- Enhanced box-shadow on hover
- Improved selection feedback

#### Interaction Enhancements
```css
.tile:hover {
  transform: translateY(-2px);
  box-shadow: var(--shadow-hover);
}

.tile.sel,
.tile.multi {
  transform: translateY(-2px);
  box-shadow: var(--shadow-hover);
}
```

### 3. Sidebar (`.sidebar-item`)

#### Visual Changes
- Increased height from 30px to 32px
- Larger font size (12px → 14px)
- Bold weight for active items
- Accent-colored left border indicator

#### Interaction Enhancements
```css
.sidebar-item {
  height: 32px;
  padding: 0 10px;
  font-size: var(--text-14);
  font-weight: 500;
  gap: 10px;
  border-radius: var(--radius-control);
  transition: all 150ms ease;
}

.sidebar-item:hover {
  background: var(--sidebar-item-hover);
  transform: translateX(4px);
}

.sidebar-item.active {
  background: var(--sidebar-item-active);
  font-weight: 600;
  color: var(--text-primary);
}

.sidebar-item.active::before {
  content: "";
  position: absolute;
  left: 8px;
  top: 50%;
  width: 3px;
  height: 20px;
  background: var(--accent);
  transform: translateY(-50%);
}
```

### 4. Command Buttons (`.cmd-btn`, `.icon-btn`)

#### Visual Changes
- Increased size from 34px to 32px
- Subtle hover scale animation
- Improved press feedback

#### Interaction Enhancements
```css
.cmd-btn, .icon-btn {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  transition: all 150ms ease;
}

.cmd-btn:hover, .icon-btn:hover {
  transform: scale(1.05);
  background: var(--surface-control-hover);
}

.cmd-btn:active, .icon-btn:active {
  transform: scale(0.95);
  background: var(--surface-control-pressed);
}
```

## New Design Tokens

Added to `src/styles/tokens.css`:

```css
--gradient-overlay: linear-gradient(90deg, rgba(0,0,0,0.05) 0%, transparent 100%);
--focus-glow: 0 0 0 3px var(--accent-soft);
--shadow-hover: 0 8px 24px rgba(0,0,0,0.20);
--sidebar-item-hover: rgba(255,255,255,0.08);
--sidebar-item-active: rgba(0,120,212,0.16);
--success: #107c10;
--success-soft: rgba(16, 124, 16, 0.16);
--warning: #ca5010;
--error: #d13438;
--badge-pop: 1.2s cubic-bezier(0.34, 1.56, 0.69, 1);
```

> `--sidebar-item-hover` and `--sidebar-item-active` are overridden in `src/styles/themes.css`
> for the light theme, where a white overlay would be invisible.
>
> `--badge-pop` is an animation **shorthand** (`<duration> <easing>`) so it can be used
> directly in `animation: badge-pop var(--badge-pop) forwards;`.

## State Color Utilities

Added semantic color classes for consistent state feedback:

```css
.success-color { color: var(--success); }
.success-color-bg { background: var(--success-soft); color: var(--success); }

.error-color { color: var(--error); }
.error-color-bg { background: rgba(209, 52, 56, 0.16); color: var(--error); }

.warning-color { color: var(--warning); }
.warning-color-bg { background: rgba(202, 80, 16, 0.16); color: var(--warning); }
```

## Animation: Badge Pop

New keyframe animation for badge appearances:

```css
@keyframes badge-pop {
  0% { transform: scale(0.5); opacity: 0; }
  70% { transform: scale(1.1); }
  100% { transform: scale(1); opacity: 1; }
}

.tile-badge {
  animation: badge-pop var(--badge-pop) forwards;
}
```

## Files Modified

1. `src/styles/picker.css` - Added design enhancements
2. `src/styles/tokens.css` - Added new design tokens

## Testing

All existing tests pass:
- 20 unit tests passed
- Controls spacing test verified
- Runtime fixes tests verified

## Next Steps

1. **Optional**: Add smooth slide-up animation for modal dialogs
2. **Optional**: Implement skeleton loading for reaction thumbnails
3. **Optional**: Add empty state illustrations
4. **Optional**: Create a settings customization panel for colors/themes