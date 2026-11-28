-- Reference data: the 18 service categories and their technical skills. Needed in every
-- environment (including production), so it lives in a migration rather than the dev seed.
-- Administrators can add, rename or deactivate entries afterwards.

INSERT INTO categories (id, slug, name, description, sort_order, active, updated_at) VALUES (gen_random_uuid(), 'frontend-development', 'Frontend development', 'User interfaces for the web: React, Vue, Angular, accessibility and performance.', 1, true, now());
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'react', 'React', id, true, now() FROM categories WHERE slug = 'frontend-development' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'vue-js', 'Vue.js', id, true, now() FROM categories WHERE slug = 'frontend-development' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'angular', 'Angular', id, true, now() FROM categories WHERE slug = 'frontend-development' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'svelte', 'Svelte', id, true, now() FROM categories WHERE slug = 'frontend-development' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'next-js', 'Next.js', id, true, now() FROM categories WHERE slug = 'frontend-development' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'typescript', 'TypeScript', id, true, now() FROM categories WHERE slug = 'frontend-development' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'javascript', 'JavaScript', id, true, now() FROM categories WHERE slug = 'frontend-development' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'html-and-css', 'HTML & CSS', id, true, now() FROM categories WHERE slug = 'frontend-development' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'tailwind-css', 'Tailwind CSS', id, true, now() FROM categories WHERE slug = 'frontend-development' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'web-accessibility', 'Web accessibility', id, true, now() FROM categories WHERE slug = 'frontend-development' ON CONFLICT (slug) DO NOTHING;

INSERT INTO categories (id, slug, name, description, sort_order, active, updated_at) VALUES (gen_random_uuid(), 'backend-development', 'Backend development', 'Server-side applications, business logic and integrations.', 2, true, now());
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'node-js', 'Node.js', id, true, now() FROM categories WHERE slug = 'backend-development' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'express', 'Express', id, true, now() FROM categories WHERE slug = 'backend-development' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'nestjs', 'NestJS', id, true, now() FROM categories WHERE slug = 'backend-development' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'python', 'Python', id, true, now() FROM categories WHERE slug = 'backend-development' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'django', 'Django', id, true, now() FROM categories WHERE slug = 'backend-development' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'fastapi', 'FastAPI', id, true, now() FROM categories WHERE slug = 'backend-development' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'go', 'Go', id, true, now() FROM categories WHERE slug = 'backend-development' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'java', 'Java', id, true, now() FROM categories WHERE slug = 'backend-development' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'spring-boot', 'Spring Boot', id, true, now() FROM categories WHERE slug = 'backend-development' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'php', 'PHP', id, true, now() FROM categories WHERE slug = 'backend-development' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'laravel', 'Laravel', id, true, now() FROM categories WHERE slug = 'backend-development' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'ruby-on-rails', 'Ruby on Rails', id, true, now() FROM categories WHERE slug = 'backend-development' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'csharp', 'C#', id, true, now() FROM categories WHERE slug = 'backend-development' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'net', '.NET', id, true, now() FROM categories WHERE slug = 'backend-development' ON CONFLICT (slug) DO NOTHING;

INSERT INTO categories (id, slug, name, description, sort_order, active, updated_at) VALUES (gen_random_uuid(), 'full-stack-development', 'Full-stack development', 'End-to-end web applications from database to interface.', 3, true, now());
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'mern-stack', 'MERN stack', id, true, now() FROM categories WHERE slug = 'full-stack-development' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'remix', 'Remix', id, true, now() FROM categories WHERE slug = 'full-stack-development' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'nuxt', 'Nuxt', id, true, now() FROM categories WHERE slug = 'full-stack-development' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'graphql', 'GraphQL', id, true, now() FROM categories WHERE slug = 'full-stack-development' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'trpc', 'tRPC', id, true, now() FROM categories WHERE slug = 'full-stack-development' ON CONFLICT (slug) DO NOTHING;

INSERT INTO categories (id, slug, name, description, sort_order, active, updated_at) VALUES (gen_random_uuid(), 'wordpress-development', 'WordPress development', 'Themes, plugins, performance and maintenance for WordPress sites.', 4, true, now());
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'wordpress', 'WordPress', id, true, now() FROM categories WHERE slug = 'wordpress-development' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'woocommerce', 'WooCommerce', id, true, now() FROM categories WHERE slug = 'wordpress-development' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'gutenberg-blocks', 'Gutenberg blocks', id, true, now() FROM categories WHERE slug = 'wordpress-development' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'elementor', 'Elementor', id, true, now() FROM categories WHERE slug = 'wordpress-development' ON CONFLICT (slug) DO NOTHING;

INSERT INTO categories (id, slug, name, description, sort_order, active, updated_at) VALUES (gen_random_uuid(), 'shopify-development', 'Shopify development', 'Shopify themes, apps and storefront customisation.', 5, true, now());
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'shopify', 'Shopify', id, true, now() FROM categories WHERE slug = 'shopify-development' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'shopify-liquid', 'Shopify Liquid', id, true, now() FROM categories WHERE slug = 'shopify-development' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'shopify-apps', 'Shopify apps', id, true, now() FROM categories WHERE slug = 'shopify-development' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'hydrogen', 'Hydrogen', id, true, now() FROM categories WHERE slug = 'shopify-development' ON CONFLICT (slug) DO NOTHING;

INSERT INTO categories (id, slug, name, description, sort_order, active, updated_at) VALUES (gen_random_uuid(), 'ecommerce-development', 'E-commerce development', 'Online stores, checkout flows and catalogue management.', 6, true, now());
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'magento', 'Magento', id, true, now() FROM categories WHERE slug = 'ecommerce-development' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'bigcommerce', 'BigCommerce', id, true, now() FROM categories WHERE slug = 'ecommerce-development' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'medusa', 'Medusa', id, true, now() FROM categories WHERE slug = 'ecommerce-development' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'payment-gateway-integration', 'Payment gateway integration', id, true, now() FROM categories WHERE slug = 'ecommerce-development' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'product-catalogue-management', 'Product catalogue management', id, true, now() FROM categories WHERE slug = 'ecommerce-development' ON CONFLICT (slug) DO NOTHING;

INSERT INTO categories (id, slug, name, description, sort_order, active, updated_at) VALUES (gen_random_uuid(), 'mobile-app-development', 'Mobile application development', 'Native and cross-platform apps for iOS and Android.', 7, true, now());
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'react-native', 'React Native', id, true, now() FROM categories WHERE slug = 'mobile-app-development' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'flutter', 'Flutter', id, true, now() FROM categories WHERE slug = 'mobile-app-development' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'swift', 'Swift', id, true, now() FROM categories WHERE slug = 'mobile-app-development' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'swiftui', 'SwiftUI', id, true, now() FROM categories WHERE slug = 'mobile-app-development' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'kotlin', 'Kotlin', id, true, now() FROM categories WHERE slug = 'mobile-app-development' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'android', 'Android', id, true, now() FROM categories WHERE slug = 'mobile-app-development' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'ios', 'iOS', id, true, now() FROM categories WHERE slug = 'mobile-app-development' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'expo', 'Expo', id, true, now() FROM categories WHERE slug = 'mobile-app-development' ON CONFLICT (slug) DO NOTHING;

INSERT INTO categories (id, slug, name, description, sort_order, active, updated_at) VALUES (gen_random_uuid(), 'api-development', 'API development', 'Design and build of REST, GraphQL and event-driven APIs.', 8, true, now());
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'rest-api-design', 'REST API design', id, true, now() FROM categories WHERE slug = 'api-development' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'openapi', 'OpenAPI', id, true, now() FROM categories WHERE slug = 'api-development' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'grpc', 'gRPC', id, true, now() FROM categories WHERE slug = 'api-development' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'webhooks', 'Webhooks', id, true, now() FROM categories WHERE slug = 'api-development' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'api-security', 'API security', id, true, now() FROM categories WHERE slug = 'api-development' ON CONFLICT (slug) DO NOTHING;

INSERT INTO categories (id, slug, name, description, sort_order, active, updated_at) VALUES (gen_random_uuid(), 'database-development', 'Database development', 'Schema design, query optimisation, migrations and data modelling.', 9, true, now());
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'postgresql', 'PostgreSQL', id, true, now() FROM categories WHERE slug = 'database-development' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'mysql', 'MySQL', id, true, now() FROM categories WHERE slug = 'database-development' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'mongodb', 'MongoDB', id, true, now() FROM categories WHERE slug = 'database-development' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'redis', 'Redis', id, true, now() FROM categories WHERE slug = 'database-development' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'sql', 'SQL', id, true, now() FROM categories WHERE slug = 'database-development' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'prisma', 'Prisma', id, true, now() FROM categories WHERE slug = 'database-development' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'database-performance-tuning', 'Database performance tuning', id, true, now() FROM categories WHERE slug = 'database-development' ON CONFLICT (slug) DO NOTHING;

INSERT INTO categories (id, slug, name, description, sort_order, active, updated_at) VALUES (gen_random_uuid(), 'saas-development', 'SaaS development', 'Multi-tenant products, subscriptions and admin tooling.', 10, true, now());
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'multi-tenancy', 'Multi-tenancy', id, true, now() FROM categories WHERE slug = 'saas-development' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'stripe-billing', 'Stripe Billing', id, true, now() FROM categories WHERE slug = 'saas-development' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'role-based-access-control', 'Role-based access control', id, true, now() FROM categories WHERE slug = 'saas-development' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'saas-architecture', 'SaaS architecture', id, true, now() FROM categories WHERE slug = 'saas-development' ON CONFLICT (slug) DO NOTHING;

INSERT INTO categories (id, slug, name, description, sort_order, active, updated_at) VALUES (gen_random_uuid(), 'ai-integrations', 'AI integrations', 'Integrating language models and machine learning into products.', 11, true, now());
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'llm-integration', 'LLM integration', id, true, now() FROM categories WHERE slug = 'ai-integrations' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'retrieval-augmented-generation', 'Retrieval-augmented generation', id, true, now() FROM categories WHERE slug = 'ai-integrations' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'prompt-engineering', 'Prompt engineering', id, true, now() FROM categories WHERE slug = 'ai-integrations' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'vector-databases', 'Vector databases', id, true, now() FROM categories WHERE slug = 'ai-integrations' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'openai-api', 'OpenAI API', id, true, now() FROM categories WHERE slug = 'ai-integrations' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'anthropic-api', 'Anthropic API', id, true, now() FROM categories WHERE slug = 'ai-integrations' ON CONFLICT (slug) DO NOTHING;

INSERT INTO categories (id, slug, name, description, sort_order, active, updated_at) VALUES (gen_random_uuid(), 'workflow-automation', 'Workflow automation', 'Automating business processes and connecting systems.', 12, true, now());
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'n8n', 'n8n', id, true, now() FROM categories WHERE slug = 'workflow-automation' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'zapier', 'Zapier', id, true, now() FROM categories WHERE slug = 'workflow-automation' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'make', 'Make', id, true, now() FROM categories WHERE slug = 'workflow-automation' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'google-apps-script', 'Google Apps Script', id, true, now() FROM categories WHERE slug = 'workflow-automation' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'python-scripting', 'Python scripting', id, true, now() FROM categories WHERE slug = 'workflow-automation' ON CONFLICT (slug) DO NOTHING;

INSERT INTO categories (id, slug, name, description, sort_order, active, updated_at) VALUES (gen_random_uuid(), 'software-engineering', 'Software engineering', 'Architecture, code quality and general-purpose software.', 13, true, now());
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'software-architecture', 'Software architecture', id, true, now() FROM categories WHERE slug = 'software-engineering' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'system-design', 'System design', id, true, now() FROM categories WHERE slug = 'software-engineering' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'rust', 'Rust', id, true, now() FROM categories WHERE slug = 'software-engineering' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'cplusplus', 'C++', id, true, now() FROM categories WHERE slug = 'software-engineering' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'desktop-applications', 'Desktop applications', id, true, now() FROM categories WHERE slug = 'software-engineering' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'electron', 'Electron', id, true, now() FROM categories WHERE slug = 'software-engineering' ON CONFLICT (slug) DO NOTHING;

INSERT INTO categories (id, slug, name, description, sort_order, active, updated_at) VALUES (gen_random_uuid(), 'website-maintenance', 'Website maintenance', 'Ongoing updates, monitoring, backups and security patching.', 14, true, now());
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'website-security-hardening', 'Website security hardening', id, true, now() FROM categories WHERE slug = 'website-maintenance' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'website-migration', 'Website migration', id, true, now() FROM categories WHERE slug = 'website-maintenance' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'uptime-monitoring', 'Uptime monitoring', id, true, now() FROM categories WHERE slug = 'website-maintenance' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'performance-optimisation', 'Performance optimisation', id, true, now() FROM categories WHERE slug = 'website-maintenance' ON CONFLICT (slug) DO NOTHING;

INSERT INTO categories (id, slug, name, description, sort_order, active, updated_at) VALUES (gen_random_uuid(), 'bug-fixing', 'Bug fixing', 'Diagnosing and fixing defects in existing code.', 15, true, now());
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'debugging', 'Debugging', id, true, now() FROM categories WHERE slug = 'bug-fixing' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'code-review', 'Code review', id, true, now() FROM categories WHERE slug = 'bug-fixing' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'legacy-code-refactoring', 'Legacy code refactoring', id, true, now() FROM categories WHERE slug = 'bug-fixing' ON CONFLICT (slug) DO NOTHING;

INSERT INTO categories (id, slug, name, description, sort_order, active, updated_at) VALUES (gen_random_uuid(), 'devops-cloud', 'DevOps and cloud engineering', 'Infrastructure, CI/CD, containers and cloud platforms.', 16, true, now());
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'aws', 'AWS', id, true, now() FROM categories WHERE slug = 'devops-cloud' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'google-cloud', 'Google Cloud', id, true, now() FROM categories WHERE slug = 'devops-cloud' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'microsoft-azure', 'Microsoft Azure', id, true, now() FROM categories WHERE slug = 'devops-cloud' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'docker', 'Docker', id, true, now() FROM categories WHERE slug = 'devops-cloud' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'kubernetes', 'Kubernetes', id, true, now() FROM categories WHERE slug = 'devops-cloud' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'terraform', 'Terraform', id, true, now() FROM categories WHERE slug = 'devops-cloud' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'github-actions', 'GitHub Actions', id, true, now() FROM categories WHERE slug = 'devops-cloud' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'linux-administration', 'Linux administration', id, true, now() FROM categories WHERE slug = 'devops-cloud' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'cloudflare', 'Cloudflare', id, true, now() FROM categories WHERE slug = 'devops-cloud' ON CONFLICT (slug) DO NOTHING;

INSERT INTO categories (id, slug, name, description, sort_order, active, updated_at) VALUES (gen_random_uuid(), 'ui-ux-implementation', 'UI/UX implementation', 'Turning designs into precise, accessible, responsive interfaces.', 17, true, now());
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'figma-to-code', 'Figma to code', id, true, now() FROM categories WHERE slug = 'ui-ux-implementation' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'design-systems', 'Design systems', id, true, now() FROM categories WHERE slug = 'ui-ux-implementation' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'responsive-design', 'Responsive design', id, true, now() FROM categories WHERE slug = 'ui-ux-implementation' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'animation', 'Animation', id, true, now() FROM categories WHERE slug = 'ui-ux-implementation' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'storybook', 'Storybook', id, true, now() FROM categories WHERE slug = 'ui-ux-implementation' ON CONFLICT (slug) DO NOTHING;

INSERT INTO categories (id, slug, name, description, sort_order, active, updated_at) VALUES (gen_random_uuid(), 'testing-qa', 'Testing and quality assurance', 'Automated and manual testing, test strategy and QA.', 18, true, now());
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'playwright', 'Playwright', id, true, now() FROM categories WHERE slug = 'testing-qa' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'cypress', 'Cypress', id, true, now() FROM categories WHERE slug = 'testing-qa' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'jest', 'Jest', id, true, now() FROM categories WHERE slug = 'testing-qa' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'vitest', 'Vitest', id, true, now() FROM categories WHERE slug = 'testing-qa' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'selenium', 'Selenium', id, true, now() FROM categories WHERE slug = 'testing-qa' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'manual-testing', 'Manual testing', id, true, now() FROM categories WHERE slug = 'testing-qa' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'load-testing', 'Load testing', id, true, now() FROM categories WHERE slug = 'testing-qa' ON CONFLICT (slug) DO NOTHING;
INSERT INTO skills (id, slug, name, category_id, active, updated_at) SELECT gen_random_uuid(), 'penetration-testing', 'Penetration testing', id, true, now() FROM categories WHERE slug = 'testing-qa' ON CONFLICT (slug) DO NOTHING;

