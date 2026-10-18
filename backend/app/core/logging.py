import logging
from typing import Any

try:
    import structlog
    HAS_STRUCTLOG = True
except ImportError:
    HAS_STRUCTLOG = False

class SafeLoggerWrapper:
    """Wraps standard logging.Logger to accept structured kwargs if structlog is not available."""
    def __init__(self, logger: logging.Logger):
        self._logger = logger

    def _format_msg(self, msg: str, kwargs: dict[str, Any]) -> str:
        if not kwargs:
            return msg
        kv = " ".join(f"{k}={v}" for k, v in kwargs.items())
        return f"{msg} | {kv}"

    def debug(self, msg: str, *args, **kwargs):
        self._logger.debug(self._format_msg(msg, kwargs), *args)

    def info(self, msg: str, *args, **kwargs):
        self._logger.info(self._format_msg(msg, kwargs), *args)

    def warning(self, msg: str, *args, **kwargs):
        self._logger.warning(self._format_msg(msg, kwargs), *args)

    def error(self, msg: str, *args, **kwargs):
        self._logger.error(self._format_msg(msg, kwargs), *args)

    def exception(self, msg: str, *args, **kwargs):
        self._logger.exception(self._format_msg(msg, kwargs), *args)

def configure_logging(level: str = "INFO"):
    log_level = getattr(logging, level.upper(), logging.INFO)
    logging.basicConfig(
        level=log_level,
        format="%(asctime)s [%(levelname)s] %(name)s: %(message)s"
    )
    
    if HAS_STRUCTLOG:
        structlog.configure(
            processors=[
                structlog.stdlib.add_log_level,
                structlog.stdlib.add_logger_name,
                structlog.processors.TimeStamper(fmt="iso"),
                structlog.processors.KeyValueRenderer(),
            ],
            wrapper_class=structlog.make_filtering_bound_logger(log_level),
            logger_factory=structlog.stdlib.LoggerFactory(),
        )

if HAS_STRUCTLOG:
    logger = structlog.get_logger("knowledgebench")
else:
    logger = SafeLoggerWrapper(logging.getLogger("knowledgebench"))

def get_logger(name: str = "knowledgebench"):
    if HAS_STRUCTLOG:
        return structlog.get_logger(name)
    return SafeLoggerWrapper(logging.getLogger(name))

