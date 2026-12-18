- The challenge source is in `boxes-src`
- It will build 2 docker images, one for challenge and one for bot, so both must be defined with required ENV variables in cluster
- public has partial source


- structure should be similar to this in cluster:
```
    {
      namespace = "boxes"

      images = [
        {
          name         = "boxes-final"
          image        = "boxes-final"
          requests_mem = "256Mi"
          requests_cpu = "250m"
          limits_mem   = "512Mi"
          limits_cpu   = "1"
          replicas     = 1
          targetPort   = 3000

          env_vars = {
            PORT                   = "3000"
            PUBLIC_PORT            = "80"
            PUBLIC_ORIGIN          = "https://boxes-final.haard.labyrinthctf.live"

            BOT_URL                = "http://boxes-bot:80"

            ADMIN_USERNAME         = "admin-30b9371e87ff"
            ADMIN_PASSWORD         = "5HkgYvclt-Bn3sgiycY--eh0cecS3UVD"

            ADMIN_BOX_SECRET       = "bml0ZXt0aDNfYjB4XzFzXzRfbDEzfQ=="

            JWT_SECRET             = "8fbffd09e4a1cda7b1ac5a5d461955c4b1fbdea837f049bbc8d714553c52e723"

            TRUST_PROXY_HOPS       = "1"
            SUBMIT_COOLDOWN_MS     = "15000"
            BOT_REQUEST_TIMEOUT_MS = "180000"
          }

          public_access_enabled = true
          rl_avg                = 480
          rl_burst              = 200
          rl_window             = "1m"
        },

        {
          name         = "boxes-bot"
          image        = "boxes-bot"
          requests_mem = "512Mi"
          requests_cpu = "500m"
          limits_mem   = "1Gi"
          limits_cpu   = "2"
          replicas     = 1
          targetPort   = 4000

          env_vars = {
            BOT_PORT                = "4000"
            BOT_HOST                = "0.0.0.0"

            PUBLIC_ORIGIN           = "https://boxes-final.haard.labyrinthctf.live"

            ADMIN_USERNAME          = "admin-30b9371e87ff"
            ADMIN_PASSWORD          = "5HkgYvclt-Bn3sgiycY--eh0cecS3UVD"

            BOT_VISIT_TIMEOUT_MS    = "30000"
            BOT_RATE_LIMIT          = "1"
            BOT_RATE_WINDOW_SECONDS = "15"
          }

          public_access_enabled = false
          rl_avg                = 480
          rl_burst              = 200
          rl_window             = "1m"
        }
      ]
    },
```
