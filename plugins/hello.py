"""Example plugin. Any plugins/*.py with register(api) is loaded at start-up.

Bind it in config.json, e.g.  "bindings": { "rock": "say_hello" }
or choose "say_hello" as the action when recording a gesture (key v).
"""


def register(api):
    @api.action("say_hello")
    def say_hello(ctx):
        api.notify(f"Hello from the '{ctx.gesture}' gesture!")
