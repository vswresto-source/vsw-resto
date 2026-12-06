from datetime import datetime, timezone

from fastapi import FastAPI

app = FastAPI(
    title="VSW FoodTech API Gateway",
    description="Restaurant and Function Hall Management SaaS",
    version="1.0.0",
)


@app.get("/")
async def root():
    return {
        "product": "VSW FoodTech",
        "message": "Backend API Gateway is running",
        "status": "success",
    }


@app.get("/health")
async def health():
    return {
        "status": "healthy",
        "service": "api-gateway",
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }
