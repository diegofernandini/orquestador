# Goal: Quiero un app para crear contenido en redes sociales

## 1. Plan del Orquestador
## Objetivo
Crear una aplicación móvil para crear y publicar contenido en redes sociales.

## Requerimientos
- **Registro de usuario**: permite a los usuarios registrarse con correo electrónico o cuenta de red social.
- **Creación de contenido**: ofrece herramientas para crear contenido visual (fotos, videos) y textual (posts).
- **Edición de contenido**: incluye opciones para editar texto, agregar emojis, imágenes y otros elementos multimedia.
- **Publicación en redes sociales**: integra popularidades como Facebook, Instagram, Twitter, LinkedIn y YouTube.
- **Gestión de cuentas**: permite a los usuarios administrar sus perfiles y credenciales de cada plataforma conectada.
- **Almacenamiento de biblioteca de medios**: almacena la galería de fotos y videos utilizados por el usuario.
- **Filtro de privacidad**: protege la información personal del usuario y garantiza su seguridad.

## 2. Arquitectura
## Estructura de Archivos
- rrss/
  - src/
    - auth.py
    - content_creation.py
    - content_editing.py
    - social_media_integration.py
    - user_management.py
    - media_library.py
    - privacy_filter.py
  - tests/
    - test_auth.py
    - test_content_creation.py
    - test_content_editing.py
    - test_social_media_integration.py
    - test_user_management.py
    - test_media_library.py
    - test_privacy_filter.py

## Patrones y Decisiones
- Utilizar patrón Singleton para la gestión de cuentas.
- Implementar patron MVC (Model View Controller) en las interfaces de usuario.

## Módulos y Responsabilidades
- `auth.py`: Manejo del registro y autenticación de usuarios.
- `content_creation.py`: Herramientas para crear contenido visual y textual.
- `content_editing.py`: Funcionalidad para editar texto, emojis, imágenes y otros elementos multimedia.
- `social_media_integration.py`: Integración con redes sociales como Facebook, Instagram, Twitter, LinkedIn y YouTube.
- `user_management.py`: Gestión de perfiles y credenciales de cada plataforma conectada.
- `media_library.py`: Almacenamiento y gestión de la galería de fotos y videos utilizados por el usuario.
- `privacy_filter.py`: Implementación de filtros de privacidad para proteger información personal.

## 3. Implementación
### FILE: rrss/src/auth.py
```python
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
```

### FILE: rrss/src/content_creation.py
```python
def create_post(text, media=None):
    # Crear un nuevo post con texto y opcionalmente medios (imagen/video)
    pass
```

### FILE: rrss/src/content_editing.py
```python
def edit_text(post_id, new_text):
    # Editar el texto de una publicación existente
    pass

def add_media_to_post(post_id, media_file):
    # Añadir archivo multimedia a una publicación existente
    pass
```

### FILE: rrss/src/social_media_integration.py
```python
class SocialMediaIntegration:
    def connect_facebook(self, access_token):
        # Conectar la cuenta de Facebook usando token de acceso
        pass

    def connect_instagram(self, access_token):
        # Conectar la cuenta de Instagram usando token de acceso
        pass

    def connect_twitter(self, access_token):
        # Conectar la cuenta de Twitter usando token de acceso
        pass

    def connect_linkedin(self, access_token):
        # Conectar la cuenta de LinkedIn usando token de acceso
        pass

    def connect_youtube(self, access_token):
        # Conectar la cuenta de YouTube usando token de acceso
        pass
```

### FILE: rrss/src/user_management.py
```python
class UserManagement:
    def update_profile(self, user_id, profile_data):
        # Actualizar el perfil del usuario con nuevos datos
        pass

    def manage_credentials(self, platform_name, credentials):
        # Gestión de credenciales para una plataforma específica
        pass
```

### FILE: rrss/src/media_library.py
```python
def add_media(media_file_path):
    # Añadir un archivo multimedia a la biblioteca
    pass

def remove_media(media_id):
    # Eliminar un archivo multimedia de la biblioteca por su ID
    pass
```

### FILE: rrss/src/privacy_filter.py
```python
class PrivacyFilter:
    def apply_filters(self, post_data, filters):
        # Aplicar filtros de privacidad al contenido del usuario antes de publicarlo
        pass
```
```

### FILE: rrss/tests/test_auth.py
```python
import unittest
from src.auth import Auth

class TestAuth(unittest.TestCase):
    def test_register_user(self):
        auth = Auth()
        result = auth.register_user('test@example.com', 'password123')
        self.assertTrue(result)

    def test_login_user(self):
        auth = Auth()
        result = auth.login_user('test@example.com', 'password123')
        self.assertTrue(result)
```

### FILE: rrss/tests/test_content_creation.py
```python
import unittest

class TestContentCreation(unittest.TestCase):
    def test_create_post_with_text_only(self):
        post_id = create_post("Hello, world!")
        self.assertIsNotNone(post_id)

    def test_create_post_with_media(self):
        media_file_path = "path/to/media/file"
        post_id = create_post("Check this out!", media=media_file_path)
        self.assertIsNotNone(post_id)
```

### FILE: rrss/tests/test_content_editing.py
```python
import unittest

class TestContentEditing(unittest.TestCase):
    def test_edit_text(self):
        result = edit_text(1234567890, "New text")
        self.assertTrue(result)

    def test_add_media_to_post(self):
        media_file_path = "path/to/new/media/file"
        result = add_media_to_post(1234567890, media_file_path)
        self.assertTrue(result)
```

### FILE: rrss/tests/test_social_media_integration.py
```python
import unittest
from src.social_media_integration import SocialMediaIntegration

class TestSocialMediaIntegration(unittest.TestCase):
    def setUp(self):
        self.integration = SocialMediaIntegration()

    def test_connect_facebook(self):
        access_token = 'dummy_access_token'
        result = self.integration.connect_facebook(access_token)
        self.assertTrue(result)

    def test_connect_instagram(self):
        access_token = 'dummy_access_token'
        result = self.integration.connect_instagram(access_token)
        self.assertTrue(result)

    # Similar tests for Twitter, LinkedIn and YouTube can be added here.
```

### FILE: rrss/tests/test_user_management.py
```python
import unittest
from src.user_management import UserManagement

class TestUserManagement(unittest.TestCase):
    def setUp(self):
        self.manager = UserManagement()

    def test_update_profile(self):
        profile_data = {'name': 'John Doe', 'bio': 'Developer'}
        result = self.manager.update_profile(1234567890, profile_data)
        self.assertTrue(result)

    def test_manage_credentials(self):
        credentials = {'username': 'johndoe', 'password': 'securepass'}
        result = self.manager.manage_credentials('Facebook', credentials)
        self.assertTrue(result)
```

### FILE: rrss/tests/test_media_library.py
```python
import unittest

class TestMediaLibrary(unittest.TestCase):
    def test_add_media(self):
        media_file_path = "path/to/media/file"
        result = add_media(media_file_path)
        self.assertIsNotNone(result)

    def test_remove_media(self):
        media_id = 1234567890
        result = remove_media(media_id)
        self.assertTrue(result)
```

### FILE: rrss/tests/test_privacy_filter.py
```python
import unittest
from src.privacy_filter import PrivacyFilter

class TestPrivacyFilter(unittest.TestCase):
    def setUp(self):
        self.filter = PrivacyFilter()

    def test_apply_filters(self):
        post_data = {'text': 'Hello, world!', 'media': ['image.jpg']}
        filters = [{'type': 'remove_hashtags'}, {'type': 'blur_faces'}]
        filtered_post = self.filter.apply_filters(post_data, filters)
        self.assertIsNotNone(filtered_post)
```
