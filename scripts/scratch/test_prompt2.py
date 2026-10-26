from langchain_core.prompts import StringPromptTemplate

class FlexibleDocumentPrompt(StringPromptTemplate):
    input_variables: list[str] = ["page_content", "source_type"]
    
    def format(self, **kwargs) -> str:
        source_type = kwargs.get("source_type", "unknown")
        text = kwargs.get("page_content", "")
        if source_type == "video":
            start = kwargs.get("start_timestamp", "N/A")
            end = kwargs.get("end_timestamp", "N/A")
            return f"Source Type: {source_type}\nStart: {start}\nEnd: {end}\nText: {text}"
        else:
            page = kwargs.get("page", "N/A")
            return f"Source Type: {source_type}\nPage: {page}\nText: {text}"

prompt = FlexibleDocumentPrompt()
print(prompt.format(page_content="Test video", source_type="video", start_timestamp=0, end_timestamp=5))
print(prompt.format(page_content="Test pdf", source_type="pdf", page=3))
