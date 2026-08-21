class Auth:
    _instance = None

    def __new__(cls):
        if cls._instance is None:
            cls._instance = super(Auth, cls).__new__(cls)
        return cls._instance

    def register_user(self, email, password):
        # Lógica de registro del usuario
        pass

    def login_user(self, email, password):
        # Lógica de inicio de sesión del usuario
        pass
