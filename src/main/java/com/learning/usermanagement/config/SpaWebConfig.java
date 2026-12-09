package com.learning.usermanagement.config;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.io.Resource;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;
import org.springframework.web.servlet.resource.PathResourceResolver;
import org.springframework.web.servlet.resource.ResourceTransformer;
import org.springframework.web.servlet.resource.ResourceTransformerChain;
import org.springframework.web.servlet.resource.TransformedResource;

import java.io.IOException;
import java.nio.charset.StandardCharsets;

@Configuration
public class SpaWebConfig implements WebMvcConfigurer {

    private static final String INDEX_HTML = "index.html";

    @Override
    public void addResourceHandlers(ResourceHandlerRegistry registry) {
        registry.addResourceHandler("/**")
                .addResourceLocations("classpath:/static/")
                .resourceChain(false)
                .addResolver(new SpaFallbackResolver())
                .addTransformer(new BaseHrefTransformer());
    }

    static class SpaFallbackResolver extends PathResourceResolver {

        @Override
        protected Resource getResource(String resourcePath, Resource location) throws IOException {
            Resource requested = location.createRelative(resourcePath);
            if (!resourcePath.isEmpty() && requested.exists() && requested.isReadable()) {
                return requested;
            }
            if (resourcePath.startsWith("api/") || resourcePath.startsWith("h2-console")) {
                return null;
            }
            String lastSegment = resourcePath.substring(resourcePath.lastIndexOf('/') + 1);
            if (lastSegment.contains(".")) {
                return null;
            }
            Resource index = location.createRelative(INDEX_HTML);
            return index.exists() ? index : null;
        }
    }

    static class BaseHrefTransformer implements ResourceTransformer {

        @Override
        public Resource transform(HttpServletRequest request, Resource resource,
                                  ResourceTransformerChain chain) throws IOException {
            Resource transformed = chain.transform(request, resource);
            if (!INDEX_HTML.equals(transformed.getFilename())) {
                return transformed;
            }
            String html = new String(transformed.getContentAsByteArray(), StandardCharsets.UTF_8);
            String baseHref = request.getContextPath() + "/";
            html = html.replace("<base href=\"/\">", "<base href=\"" + baseHref + "\">");
            return new TransformedResource(transformed, html.getBytes(StandardCharsets.UTF_8));
        }
    }
}
