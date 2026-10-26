from pydantic import BaseModel, Field
from typing import List

class QuizQuestion(BaseModel):
    question: str = Field(description="The question text")
    options: List[str] = Field(description="Exactly 4 multiple choice options", min_length=4, max_length=4)
    correctOptionIndex: int = Field(description="The index (0-3) of the correct option in the options array", ge=0, le=3)
    explanation: str = Field(description="Detailed explanation of why the correct option is correct and others are wrong")
    difficulty: str = Field(description="Difficulty level of the question: 'easy', 'medium', or 'hard'")

class QuizGenerationResponse(BaseModel):
    questions: List[QuizQuestion] = Field(description="List of exactly 10 generated quiz questions")
    model: str = None
