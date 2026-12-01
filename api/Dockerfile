# Knight image: Python, then Knight libraries, then Knight code
# 3.12 is the version Knight was developed and tested on
FROM python:3.12-slim

# No .pyc files, and logs show up straight away
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

# The folder inside the image where Knight lives
WORKDIR /app

# Libraries first: Docker reuses this step while only the code changes
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Knight is a security tool, so it runs as an ordinary user, not root
# A fixed ID lets Kubernetes check it is not root
RUN useradd --uid 1000 --create-home knight

# Then everything that .dockerignore does not leave out, owned by knight
# so the data scripts can save downloads in data/
COPY --chown=knight:knight . .
USER knight

# Knight port inside the container
EXPOSE 5001

# docker ps shows "healthy" once Knight answers
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:5001/')"

# gunicorn is a production web server, Flask own one is only for
# development. 0.0.0.0 lets requests from outside the container in
CMD ["gunicorn", "--bind", "0.0.0.0:5001", "--workers", "2", \
     "--access-logfile", "-", "app:app"]
