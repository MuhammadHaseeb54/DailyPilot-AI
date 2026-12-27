from fastapi import APIRouter

from app.modules.assistant.router import router as assistant_router
from app.modules.auth.router import router as auth_router
from app.modules.checkins.router import router as checkins_router
from app.modules.insights.router import router as insights_router
from app.modules.integrations.router import router as integrations_router
from app.modules.reminders.router import router as reminders_router
from app.modules.scheduling.router import router as scheduling_router
from app.modules.tasks.router import router as tasks_router
from app.modules.users.router import router as users_router

api_router = APIRouter()
api_router.include_router(auth_router)
api_router.include_router(users_router)
api_router.include_router(tasks_router)
api_router.include_router(scheduling_router)
api_router.include_router(reminders_router)
api_router.include_router(checkins_router)
api_router.include_router(assistant_router)
api_router.include_router(insights_router)
api_router.include_router(integrations_router)
