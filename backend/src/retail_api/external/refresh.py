"""Download and load the verified holiday archive into the configured database."""

from retail_api.config import Settings
from retail_api.database import create_database_engine
from retail_api.external.calendar import refresh


def main() -> int:
    engine = create_database_engine(Settings())
    try:
        source = refresh(engine)
        print(source.model_dump_json())
        return int(source.status != "available")
    finally:
        engine.dispose()


if __name__ == "__main__":
    raise SystemExit(main())
