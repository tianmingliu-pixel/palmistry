"""Copy this file to plugins/my_plugin.py (no leading underscore) to start a plugin.

    def register(api):
        @api.action("open_notes")
        def open_notes(ctx):
            api.run({"type": "app", "param": "notes"}, ctx)   # "notes" must be listed in config.json "apps"

api.action(name)  register a new action id
api.run(spec, ctx) run another action (an id, or {"type": "url" | "text" | "app" | "hotkey", "param": ...})
api.notify(text)  show a message in the window
"""
