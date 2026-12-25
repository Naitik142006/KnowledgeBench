export const motionDurations = {
  fast: 0.15,
  normal: 0.22,
  moderate: 0.3,
  slow: 0.45,
  reveal: 0.38,
};

export const motionEasings = {
  // Premium cubic bezier curve for natural, responsive feel
  appleEase: [0.16, 1, 0.3, 1] as const,
  smoothOut: [0.22, 1, 0.36, 1] as const,
  smoothInOut: [0.4, 0, 0.2, 1] as const,
  easeIn: [0.4, 0, 1, 1] as const,
};

export const springPresets = {
  snappy: { type: "spring", stiffness: 450, damping: 32 } as const,
  gentle: { type: "spring", stiffness: 300, damping: 28 } as const,
  micro: { type: "spring", stiffness: 500, damping: 35 } as const,
};

