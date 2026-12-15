from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.database import engine, Base
from app.routers import entities, analytics
from app.config import settings

# Auto-create database tables on startup (ideal for local SQLite setup)
Base.metadata.create_all(bind=engine)

app = FastAPI(
    title="AI-Powered Business Insights API",
    description="Backend API for Sales Analytics, Anomaly Detection, and Natural Language Querying.",
    version="1.0.0"
)

# Allow only configured origins (CORS_ORIGINS) to call the API from a browser.
# The API uses no cookies or auth headers, so credentials are not allowed.
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)

# Register Routers
app.include_router(entities.router, prefix="/api", tags=["Entities"])
app.include_router(analytics.router, prefix="/api/analytics", tags=["Analytics & AI"])

@app.get("/api/health")
def health_check():
    """Health endpoint under /api so it is reachable through the frontend's /api proxy."""
    return {"status": "online"}


@app.get("/")
def read_root():
    return {
        "status": "online",
        "service": "AI-Powered Business Insights API",
        "documentation": "/docs"
    }

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("app.main:app", host=settings.host, port=settings.port, reload=True)
