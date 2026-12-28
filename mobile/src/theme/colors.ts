import { buildTheme } from "./palettes";

const defaultTheme = buildTheme("light", "aurora");

export const Colors = defaultTheme.colors;
export const Gradients = defaultTheme.gradients;
export const PriorityColors = defaultTheme.priorityColors;
export const StatusColors = defaultTheme.statusColors;
export const Shadows = defaultTheme.shadows;
