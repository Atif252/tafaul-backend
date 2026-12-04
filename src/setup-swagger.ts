import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { NextFunction, Request, Response } from 'express';
import { ConfigurationService } from './configuration/configuration.service';

export function setupSwagger(app: INestApplication): void {
  const config = new ConfigurationService();

  // Fail safe: outside local development, refuse to publish docs unless they
  // are protected by Basic Auth. This makes it impossible to accidentally
  // expose the full API surface publicly by setting ENABLE_DOCUMENTATION=true
  // without also setting SWAGGER_USER / SWAGGER_PASSWORD.
  const { user, password } = config.swaggerAuth;
  const hasAuth = Boolean(user && password);
  if (!hasAuth && !config.isDevelopment) {
    console.warn(
      '[swagger] Documentation is enabled but SWAGGER_USER/SWAGGER_PASSWORD ' +
        'are not set — skipping setup to avoid exposing the API publicly.',
    );
    return;
  }

  // When credentials are configured, gate the docs routes behind HTTP Basic
  // Auth so the API surface isn't publicly browsable.
  if (hasAuth) {
    const expected =
      'Basic ' + Buffer.from(`${user}:${password}`).toString('base64');
    app.use(
      ['/documentation', '/documentation-json'],
      (req: Request, res: Response, next: NextFunction) => {
        if (req.headers.authorization === expected) {
          return next();
        }
        res.set('WWW-Authenticate', 'Basic realm="API Documentation"');
        res.status(401).send('Authentication required');
      },
    );
  }

  const documentBuilder = new DocumentBuilder()
    .setTitle('Tafaul Real Estate API')
    .setDescription(
      `### REST

Routes follow the REST standard (Richardson level 3)

<details><summary>Detailed specification</summary>
<p>

**List:**
  - \`GET /<resources>/\`
    - Get the list of **<resources>** as admin
  - \`GET /user/<user_id>/<resources>/\`
    - Get the list of **<resources>** for a given **<user_id>**
    - Output a **403** if logged user is not **<user_id>**

**Detail:**
  - \`GET /<resources>/<resource_id>\`
    - Get the detail for **<resources>** of id **<resource_id>**
    - Output a **404** if not found
  - \`GET /user/<user_id>/<resources>/<resource_id>\`
    - Get the list of **<resources>** for a given **user_id**
    - Output a **404** if not found
    - Output a **403** if:
      - Logged user is not **<user_id>**
      - The **<user_id>** has no access to **<resource_id>**

**Creation / Edition / Replacement / Suppression:**
  - \`<METHOD>\` is:
    - **POST** for creation
    - **PATCH** for update (one or more fields)
    - **PUT** for replacement (all fields, not used)
    - **DELETE** for suppression (all fields, not used)
  - \`<METHOD> /<resources>/<resource_id>\`
    - Create **<resources>** with id **<resource_id>** as admin
    - Output a **400** if **<resource_id>** conflicts with existing **<resources>**
  - \`<METHOD> /user/<user_id>/<resources>/<resource_id>\`
    - Create **<resources>** with id **<resource_id>** as a given **user_id**
    - Output a **409** if **<resource_id>** conflicts with existing **<resources>**
    - Output a **403** if:
      - Logged user is not **<user_id>**
      - The **<user_id>** has no access to **<resource_id>**
</p>
</details>`,
    )
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        in: 'header',
        name: 'Authorization',
        description: 'Enter JWT token in format: Bearer <token>',
      },
      'access-token', // Name of the security scheme
    );

  if (config.swaggerConfig.version) {
    documentBuilder.setVersion(config.swaggerConfig.version);
  }

  const document = SwaggerModule.createDocument(app, documentBuilder.build());
  SwaggerModule.setup('documentation', app, document, {
    swaggerOptions: {
      persistAuthorization: true,
    },
  });
}
