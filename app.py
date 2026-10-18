from flask import Flask

app = Flask(__name__)


@app.route('/')
def index():
    return "Kinght is ready for war!"


if __name__ == '__main__':
    app.run(debug=True, port=5001)
     
