import { type Variants } from "framer-motion";
import { motionDurations, motionEasings, springPresets } from "./transitions";

export const pageVariants: Variants = {
  initial: {
    opacity: 0,
    y: 10,
  },
  animate: {
    opacity: 1,
    y: 0,
    transition: {
      duration: motionDurations.normal,
      ease: motionEasings.appleEase,
    },
  },
  exit: {
    opacity: 0,
    y: -8,
    transition: {
      duration: 0.16,
      ease: motionEasings.easeIn,
    },
  },
};

export const staggerContainerVariants: Variants = {
  hidden: { opacity: 0 },
  visible: (custom = 0.05) => ({
    opacity: 1,
    transition: {
      staggerChildren: typeof custom === "number" ? custom : 0.05,
      delayChildren: 0.04,
    },
  }),
};

export const fadeUpItemVariants: Variants = {
  hidden: { opacity: 0, y: 10 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      duration: motionDurations.moderate,
      ease: motionEasings.appleEase,
    },
  },
};

export const modalBackdropVariants: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { duration: 0.18, ease: motionEasings.smoothOut },
  },
  exit: {
    opacity: 0,
    transition: { duration: 0.14, ease: motionEasings.easeIn },
  },
};

export const modalContentVariants: Variants = {
  hidden: { opacity: 0, scale: 0.97, y: 8 },
  visible: {
    opacity: 1,
    scale: 1,
    y: 0,
    transition: {
      duration: 0.22,
      ease: motionEasings.appleEase,
    },
  },
  exit: {
    opacity: 0,
    scale: 0.98,
    y: 4,
    transition: {
      duration: 0.15,
      ease: motionEasings.easeIn,
    },
  },
};

export const dropdownVariants: Variants = {
  hidden: { opacity: 0, scale: 0.96, y: -4 },
  visible: {
    opacity: 1,
    scale: 1,
    y: 0,
    transition: {
      duration: 0.18,
      ease: motionEasings.appleEase,
    },
  },
  exit: {
    opacity: 0,
    scale: 0.96,
    y: -4,
    transition: {
      duration: 0.12,
      ease: motionEasings.easeIn,
    },
  },
};

export const toastVariants: Variants = {
  hidden: { opacity: 0, y: 20, scale: 0.95 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: springPresets.snappy,
  },
  exit: {
    opacity: 0,
    y: 10,
    scale: 0.95,
    transition: { duration: 0.15, ease: motionEasings.easeIn },
  },
};

export const cardHoverMotion = {
  whileHover: { y: -2, transition: { duration: 0.2, ease: motionEasings.appleEase } },
  whileTap: { scale: 0.985, transition: { duration: 0.1 } },
};

export const buttonPressMotion = {
  whileHover: { scale: 1.02, transition: { duration: 0.15 } },
  whileTap: { scale: 0.96, transition: { duration: 0.1 } },
};

