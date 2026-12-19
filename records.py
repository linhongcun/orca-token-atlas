"""Usage metadata shared by native readers. No prompts or response bodies."""
from typing import NamedTuple


class Call(NamedTuple):
    ts: int
    agent: str
    model: str
    input: int
    output: int
    read: int = 0
    write: int = 0
    first: int = 0
    duration: int = 0
    session: str = ''
    effort: str = ''
    status: str = '正常'
    cost: str = ''
    source: str = ''
    request: str = ''
    # Optional legacy counter identities, hashed in the private index only.
    checkpoint: str = ''
    parent_checkpoint: str = ''
