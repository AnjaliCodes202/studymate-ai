import sys
import asyncio
sys.path.append(r"C:\Users\KIIT0001\Desktop\project\Study Budy\ai-service\app")

from services.document_service import process_document

async def test():
    try:
        res = await process_document('test_lecture_001', 'https://raw.githubusercontent.com/hwchase17/chat-your-data/master/state_of_the_union.txt', {})
        print("Success")
    except Exception as e:
        import traceback; traceback.print_exc()

asyncio.run(test())
