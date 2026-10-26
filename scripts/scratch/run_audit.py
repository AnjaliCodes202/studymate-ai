import langchain
langchain.debug = True

from langchain_core.documents import Document
from app.langchain.prompts import qa_prompt
from langchain.chains.combine_documents import create_stuff_documents_chain

from langchain_core.prompts import StringPromptTemplate
class FlexibleDocumentPrompt(StringPromptTemplate):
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

document_prompt = FlexibleDocumentPrompt(input_variables=["page_content", "source_type"])
from langchain.chains.combine_documents import create_stuff_documents_chain

# Create a mock LLM that just prints what it receives
class MockLLM:
    def invoke(self, prompt, **kwargs):
        print("\n=== FINAL PROMPT ===")
        print(prompt.to_string())
        print("====================\n")
        
        # Token counts (approximate using tiktoken)
        import tiktoken
        enc = tiktoken.get_encoding("cl100k_base")
        
        # We can extract messages
        messages = prompt.to_messages()
        sys_msg = messages[0].content
        user_msg = messages[1].content
        
        # approximate context vs prompt tokens
        context_str = sys_msg.split("Context:\\n")[1] if "Context:\\n" in sys_msg else ""
        context_tokens = len(enc.encode(context_str))
        sys_tokens = len(enc.encode(sys_msg))
        user_tokens = len(enc.encode(user_msg))
        
        print(f"Context Tokens: {context_tokens}")
        print(f"Prompt Tokens (System + Human without Context): {sys_tokens - context_tokens + user_tokens}")
        print(f"Total Input Tokens: {sys_tokens + user_tokens}")
        
        return "MOCK ANSWER"

from langchain_core.language_models.chat_models import BaseChatModel
from langchain_core.messages import BaseMessage
from langchain_core.outputs import ChatResult, ChatGeneration
from pydantic import PrivateAttr
import tiktoken

class MyFakeLLM(BaseChatModel):
    def _generate(self, messages, stop=None, run_manager=None, **kwargs) -> ChatResult:
        print("\n=== FINAL PROMPT ===")
        print("\n".join(m.content for m in messages))
        print("====================\n")
        
        sys_msg = messages[0].content
        user_msg = messages[1].content
        
        enc = tiktoken.get_encoding("cl100k_base")
        context_str = sys_msg.split("Context:\n")[1] if "Context:\n" in sys_msg else sys_msg
        
        context_tokens = len(enc.encode(context_str))
        sys_tokens = len(enc.encode(sys_msg))
        user_tokens = len(enc.encode(user_msg))
        
        print(f"Context Tokens: {context_tokens}")
        print(f"Prompt Tokens (System + Human without Context): {sys_tokens - context_tokens + user_tokens}")
        print(f"Total Input Tokens: {sys_tokens + user_tokens}")
        
        msg = BaseMessage(content="MOCK ANSWER", type="ai")
        return ChatResult(generations=[ChatGeneration(message=msg)])

    @property
    def _llm_type(self): return "fake"

llm = MyFakeLLM()

chain = create_stuff_documents_chain(llm, qa_prompt, document_prompt=document_prompt)

docs = [
    Document(
        page_content="This is a mock PDF with some real unique answe",
        metadata={"source_type": "pdf", "page": 0, "lecture_id": "123"}
    )
]

print("Calling chain...")
chain.invoke({"input": "What is inside this PDF?", "context": docs})
