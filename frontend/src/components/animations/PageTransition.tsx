import React from "react";
import { motion, useReducedMotion } from "framer-motion";
import { pageVariants } from "../../animations/variants";

interface PageTransitionProps {
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
}

export const PageTransition: React.FC<PageTransitionProps> = ({
  children,
  className = "",
  style,
}) => {
  const shouldReduceMotion = useReducedMotion();

  if (shouldReduceMotion) {
    return <div className={className} style={style}>{children}</div>;
  }

  return (
    <motion.div
      variants={pageVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      className={className}
      style={{ width: "100%", height: "100%", ...style }}
    >
      {children}
    </motion.div>
  );
};

export default PageTransition;

