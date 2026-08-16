import aiosqlite
import asyncio

async def check_tables():
    async with aiosqlite.connect('gst_data.db') as db:
        async with db.execute("SELECT name FROM sqlite_master WHERE type='table'") as cursor:
            tables = await cursor.fetchall()
            print('Tables:', [t[0] for t in tables])

asyncio.run(check_tables())