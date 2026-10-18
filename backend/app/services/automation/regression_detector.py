from typing import Optional, Dict, Any, Tuple
from app.core.logging import get_logger

logger = get_logger("automation.regression_detector")

def detect_score_regression(
    previous_score: Optional[float],
    current_score: float,
    threshold: float = 5.0
) -> Tuple[bool, Optional[str], Optional[str], Optional[float]]:
    """
    Compares previous evaluation composite score with current score.
    Returns:
        (is_regression, severity, description, delta)
    """
    if previous_score is None:
        return False, None, None, None

    delta = current_score - previous_score # negative means score dropped
    if delta < -threshold:
        drop = abs(delta)
        if drop >= 15.0:
            severity = "critical"
        elif drop >= 10.0:
            severity = "high"
        else:
            severity = "medium"

        description = (
            f"Automated evaluation score dropped by {drop:.1f}% "
            f"(from {previous_score:.1f} to {current_score:.1f}) following the latest source update."
        )
        logger.warning(
            f"Regression detected: {severity} drop of {drop:.1f}%",
            extra={"previous": previous_score, "current": current_score, "delta": delta}
        )
        return True, severity, description, delta

    return False, None, None, delta
