"""Interactive entry point for the hair style consultant agent.

    python run_hair_style.py
    python run_hair_style.py --prompt "Yuvarlak yüzüm var, dalgalı saç. Küllü sarı low fade nasıl durur?"
"""

import argparse
import asyncio

from app.agent.hair_stylist import HairStylistAgent
from app.logger import logger


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Pick a haircut and colour, preview it, and take the brief to the barber."
    )
    parser.add_argument(
        "--prompt",
        type=str,
        default=None,
        help="Request to run without the interactive prompt.",
    )
    return parser.parse_args()


async def main() -> None:
    args = parse_args()
    agent = HairStylistAgent()

    try:
        prompt = args.prompt or input(
            "Ne denemek istiyorsun? / What would you like to try? "
        )
        if not prompt.strip():
            logger.warning("Empty prompt provided.")
            return

        logger.warning("Processing your request...")
        await agent.run(prompt)
        logger.info("Request processing completed.")
    except KeyboardInterrupt:
        logger.warning("Operation interrupted.")


if __name__ == "__main__":
    asyncio.run(main())
