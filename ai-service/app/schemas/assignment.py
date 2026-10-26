from typing import List, Optional
from pydantic import BaseModel, Field

class ExtractedQuestion(BaseModel):
    questionNumber: str = Field(description="The question identifier (e.g., '1', '1a', 'Part B')")
    text: str = Field(description="The full text of the question, preserving markdown for code/math")
    type: str = Field(description="Must be one of: 'theory', 'coding', 'math', 'mcq'")
    points: Optional[int] = Field(default=None, description="The marks/points awarded for this question, if specified")
    mcqOptions: Optional[List[str]] = Field(default=None, description="If type is 'mcq', the list of options. Otherwise null.")

class AssignmentExtractionResponse(BaseModel):
    instructions: Optional[str] = Field(description="Global instructions for the assignment (e.g., 'Answer all questions')")
    questions: List[ExtractedQuestion] = Field(description="List of extracted questions")
    extractionMetadata: dict = Field(description="Metadata including parserVersion and extractionMethod")
