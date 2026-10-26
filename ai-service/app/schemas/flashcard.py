from pydantic import BaseModel, Field
from typing import List

class FlashcardItem(BaseModel):
    front: str = Field(description="The front of the flashcard, e.g., a term, concept title, or question.")
    back: str = Field(description="The back of the flashcard, e.g., a definition, description, or answer.")
    category: str = Field(description="The category or type of the flashcard, e.g., 'Terminology', 'Key Concept', 'Mechanism'.")

class FlashcardEnrichmentResponse(BaseModel):
    cards: List[FlashcardItem] = Field(description="A list of 5-10 additional high-quality conceptual flashcards.")
    model: str = None
