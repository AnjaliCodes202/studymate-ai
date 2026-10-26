from langchain_core.prompts import PromptTemplate

document_prompt = PromptTemplate(
    template="Source Type: {{ source_type }}\n{% if start_timestamp is not none %}Start: {{ start_timestamp }}\nEnd: {{ end_timestamp }}\n{% endif %}{% if page is not none %}Page: {{ page }}\n{% endif %}Text: {{ page_content }}",
    template_format='jinja2',
    input_variables=["page_content", "source_type"],
    partial_variables={"start_timestamp": None, "end_timestamp": None, "page": None}
)

print('Video doc:')
print(document_prompt.format(source_type='video', start_timestamp=0.0, end_timestamp=5.0, page_content='Hello Paul'))

print('PDF doc:')
print(document_prompt.format(source_type='pdf', page=1, page_content='PDF text'))
