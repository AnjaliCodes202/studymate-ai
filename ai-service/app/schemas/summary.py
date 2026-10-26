from pydantic import BaseModel, Field
from typing import List, Optional

class KeyConcept(BaseModel):
    category: str = Field(description="Broad classification of the concept")
    title: str = Field(description="Specific concept name")
    description: str = Field(description="Detailed explanation of the concept")

class Terminology(BaseModel):
    term: str = Field(description="Vocabulary word or technical term")
    definition: str = Field(description="Clear, concise definition of the term")

class ExamTopic(BaseModel):
    topic: str = Field(description="Important subject likely to appear on an exam")
    importance: str = Field(description="Why this topic matters")
    historicalAppearance: str = Field(description="Context on how often or in what way it appears in exams")

class StructuredSummary(BaseModel):
    overview: str = Field(description="A 2-3 sentence high-level summary of the entire document.")
    keyConcepts: List[KeyConcept] = Field(description="List of key concepts discussed in the text")
    terminologies: List[Terminology] = Field(description="List of important terminologies defined in the text")
    examTopics: List[ExamTopic] = Field(description="List of topics critical for exams")

class GenerateSummaryRequest(BaseModel):
    text: str = Field(description="Full text of the lecture or video transcript")
    source_type: str = Field(description="Type of source, 'lecture' or 'video'")
