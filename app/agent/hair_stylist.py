from pydantic import Field

from app.agent.toolcall import ToolCallAgent
from app.config import config
from app.prompt.hair_stylist import NEXT_STEP_PROMPT, SYSTEM_PROMPT
from app.tool import Terminate, ToolCollection
from app.tool.hair_style import (
    BarberReferenceCard,
    HairStyleCatalog,
    HairStyleVisualizer,
)


class HairStylistAgent(ToolCallAgent):
    """An agent that helps pick a haircut and colour, renders it, and writes the barber brief."""

    name: str = "HairStylist"
    description: str = (
        "Helps a user choose a haircut and hair colour, generates preview images "
        "and produces a reference card to show the barber"
    )

    system_prompt: str = SYSTEM_PROMPT.format(directory=config.workspace_root)
    next_step_prompt: str = NEXT_STEP_PROMPT

    max_observe: int = 10000
    max_steps: int = 20

    available_tools: ToolCollection = Field(
        default_factory=lambda: ToolCollection(
            HairStyleCatalog(),
            HairStyleVisualizer(),
            BarberReferenceCard(),
            Terminate(),
        )
    )
