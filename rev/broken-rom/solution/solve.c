// reference solver for the three stage challenge.
//
// stage 1: the corruptor writes one three bit mask into each of the first n rom
//          bytes, where n is the flag length, then seeds pcg64 from an fnv-1a
//          fold of those n masks and streams masks over the rest of the rom.
//          the validator pins the low nibble of every clean byte, so each head
//          position only has a handful of possible masks. the bundle states n,
//          so normally we search only that depth; without it we try n = 1, 2, ...
//          in order. walk the mask choices, replay the pcg tail and reject on
//          the first low nibble mismatch, then sha256 the survivor. the first n
//          whose full rom hashes correctly is the flag length.
//
// stage 3: rom.nte^brokenrom.nte gives the exact flip mask of every key byte.
//          the prefix "nite{" is known, so a jump ahead lcg sweep over all
//          2^32 time seeds filters the ones whose s-box produces those five
//          masks. for a survivor the causal transform is inverted with a tiny
//          dfs and the recovered flag is checked against flag.sha256.

#include <stdio.h>
#include <stdlib.h>
#include <stdint.h>
#include <string.h>
#include <pthread.h>
#include <stdatomic.h>
#include <unistd.h>
#include <openssl/sha.h>

#define LCG_A 6364136223846793005ULL
#define LCG_C 1442695040888963407ULL

#define MAX_CAND 16
#define MAX_SEEDS 4096
#define MAX_FLAG 63

#define FNV_OFFSET 0xcbf29ce484222325ULL
#define FNV_PRIME  0x100000001b3ULL

#define PCG_MUL_HI 0x2360ed051fc65da4ULL
#define PCG_MUL_LO 0x4385df649fccf645ULL

typedef struct
{
    __uint128_t state;
    __uint128_t inc;
} Pcg64;

// same pcg64 stream corrupt.c uses to hide the tail. the fold is a 64 bit
// fnv-1a over the chosen head masks, expanded with splitmix64.
static uint64_t splitmix64(uint64_t *x)
{
    uint64_t z = (*x += 0x9e3779b97f4a7c15ULL);
    z = (z ^ (z >> 30)) * 0xbf58476d1ce4e5b9ULL;
    z = (z ^ (z >> 27)) * 0x94d049bb133111ebULL;
    return z ^ (z >> 31);
}

static void pcg64_srand(Pcg64 *r, uint64_t seed)
{
    uint64_t x = seed;
    uint64_t a = splitmix64(&x);
    uint64_t b = splitmix64(&x);
    uint64_t c = splitmix64(&x);
    uint64_t d = splitmix64(&x);
    r->state = ((__uint128_t)a << 64) | b;
    r->inc   = ((__uint128_t)c << 64) | (d | 1);
}

static uint64_t pcg64_next(Pcg64 *r)
{
    __uint128_t old = r->state;
    r->state = old * (((__uint128_t)PCG_MUL_HI << 64) | PCG_MUL_LO) + r->inc;
    uint64_t x = (uint64_t)(old >> 64) ^ (uint64_t)old;
    int rot = (int)(old >> 122);
    return (x >> rot) | (x << ((64 - rot) & 63));
}

static const char charset[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_{}";

static uint8_t mask_of[256];
static uint8_t all_masks[256];
static int n_all_masks;

static uint8_t *corrupt_rom;
static uint8_t *clean_rom;
static int g_romlen;
static uint8_t g_checksum[32];
static uint8_t *g_low;                       // low nibble the clean byte must have
static uint8_t (*g_cand)[MAX_CAND];          // masks per position
static int *g_candn;

static int g_K;
static int g_split;
static uint64_t g_ntasks;
static atomic_uint_fast64_t g_task;
static atomic_int g_found;
static pthread_mutex_t g_mu = PTHREAD_MUTEX_INITIALIZER;
static int g_best_K = -1;

static uint8_t *g_flip;

static int g_flaglen;
static char *g_flag;
static uint8_t g_flag_hash[32];
static uint8_t g_S[65];
static uint8_t g_inv[256][MAX_CAND];
static int g_invn[256];
static atomic_int g_solved;

static void init_masks()
{
    for(int k = 0; k<256; k++)
    {
        int i0 = (k >> 5) & 7;
        int i1 = (k >> 2) & 7;
        int i2 = (k & 3) << 1;
        uint8_t m = (uint8_t)((1 << i0) ^ (1 << i1) ^ (1 << i2));
        mask_of[k] = m;
        int seen = 0;
        for(int i = 0; i<n_all_masks; i++)
        {
            if(all_masks[i] == m)
            {
                seen = 1;
                break;
            }
        }
        if(!seen)
        {
            all_masks[n_all_masks++] = m;
        }
    }
}

static int read_file(const char *path, uint8_t **out, long *len)
{
    FILE *f = fopen(path, "rb");
    if(f == NULL)
    {
        return 0;
    }
    fseek(f, 0, SEEK_END);
    long n = ftell(f);
    fseek(f, 0, SEEK_SET);
    uint8_t *buf = malloc(n > 0 ? n : 1);
    if(fread(buf, 1, n, f) != (size_t)n)
    {
        fclose(f);
        free(buf);
        return 0;
    }
    fclose(f);
    *out = buf;
    *len = n;
    return 1;
}

// split the nibble stream back into the low nibble each clean byte must carry
static void compute_low(const uint8_t *validator, int vdl)
{
    (void)vdl;
    int n = g_romlen;
    uint8_t *nib = malloc(n);
    for(int i = 0; i<n; i++)
    {
        nib[i] = (uint8_t)((validator[i >> 1] >> (4 * (i & 1))) & 0xF);
    }
    for(int i = 0; i<n; i++)
    {
        uint8_t prev = (i >= 3) ? g_low[i - 3] : 0;
        g_low[i] = nib[i] ^ prev;
    }
    free(nib);
}

static void build_candidates()
{
    for(int i = 0; i<g_romlen; i++)
    {
        int want = (corrupt_rom[i] ^ g_low[i]) & 0xF;
        g_candn[i] = 0;
        for(int m = 0; m<n_all_masks; m++)
        {
            if((all_masks[m] & 0xF) == want)
            {
                g_cand[i][g_candn[i]++] = all_masks[m];
            }
        }
    }
}

// depth first over the head masks. the running fnv is the pcg seed once all g_K
// masks are fixed. replay the tail, reject on the first validator mismatch, and
// only sha256 a candidate whose whole tail agrees.
static void dfs_rom(uint8_t *work, uint8_t *chosen, int pos, uint64_t fnv)
{
    if(atomic_load_explicit(&g_found, memory_order_relaxed))
    {
        return;
    }
    if(pos == g_K)
    {
        Pcg64 rng;
        pcg64_srand(&rng, fnv);
        for(int i = g_K; i<g_romlen; i++)
        {
            uint8_t k = (uint8_t)(pcg64_next(&rng) >> 32);
            uint8_t m = mask_of[k];
            if(((corrupt_rom[i] ^ m) & 0xF) != g_low[i])
            {
                return;
            }
            work[i] = (uint8_t)(corrupt_rom[i] ^ m);
        }
        for(int i = 0; i<g_K; i++)
        {
            work[i] = (uint8_t)(corrupt_rom[i] ^ chosen[i]);
        }
        uint8_t hash[32];
        SHA256(work, g_romlen, hash);
        if(memcmp(hash, g_checksum, 32) == 0)
        {
            pthread_mutex_lock(&g_mu);
            if(!atomic_load_explicit(&g_found, memory_order_relaxed))
            {
                memcpy(clean_rom, work, g_romlen);
                g_best_K = g_K;
                atomic_store_explicit(&g_found, 1, memory_order_relaxed);
            }
            pthread_mutex_unlock(&g_mu);
        }
        return;
    }
    for(int i = 0; i<g_candn[pos]; i++)
    {
        chosen[pos] = g_cand[pos][i];
        dfs_rom(work, chosen, pos + 1, (fnv ^ chosen[pos]) * FNV_PRIME);
        if(atomic_load_explicit(&g_found, memory_order_relaxed))
        {
            return;
        }
    }
}

static void *rom_worker(void *arg)
{
    (void)arg;
    uint8_t *work = malloc(g_romlen);
    uint8_t *chosen = malloc(g_K);
    while(!atomic_load_explicit(&g_found, memory_order_relaxed))
    {
        uint64_t t = atomic_fetch_add(&g_task, 1);
        if(t >= g_ntasks)
        {
            break;
        }
        uint64_t x = t;
        uint64_t fnv = FNV_OFFSET;
        for(int i = 0; i<g_split; i++)
        {
            int n = g_candn[i];
            int c = (int)(x % n);
            x /= n;
            chosen[i] = g_cand[i][c];
            fnv = (fnv ^ chosen[i]) * FNV_PRIME;
        }
        dfs_rom(work, chosen, g_split, fnv);
    }
    free(chosen);
    free(work);
    return NULL;
}

static int search_depth(int K, int nthreads)
{
    g_K = K;
    g_split = 0;
    g_ntasks = 1;
    uint64_t target = (uint64_t)64 * nthreads;
    while(g_split < g_K && g_ntasks < target)
    {
        g_ntasks *= (uint64_t)g_candn[g_split];
        g_split++;
    }

    atomic_store(&g_task, 0);
    atomic_store(&g_found, 0);

    pthread_t *th = malloc(sizeof(pthread_t) * nthreads);
    for(int i = 0; i<nthreads; i++)
    {
        pthread_create(&th[i], NULL, rom_worker, NULL);
    }
    for(int i = 0; i<nthreads; i++)
    {
        pthread_join(th[i], NULL);
    }
    free(th);

    return atomic_load_explicit(&g_found, memory_order_relaxed);
}

static void jump_coeff(int n, uint64_t *an, uint64_t *cn)
{
    uint64_t a = 1;
    uint64_t c = 0;
    for(int i = 0; i<n; i++)
    {
        a = a * LCG_A;
        c = c * LCG_A + LCG_C;
    }
    *an = a;
    *cn = c;
}

typedef struct
{
    uint64_t lo;
    uint64_t hi;
} SeedRange;

static uint64_t g_seeds[MAX_SEEDS];
static int g_nseeds;
static pthread_mutex_t g_seed_mu = PTHREAD_MUTEX_INITIALIZER;

static void *seed_worker(void *arg)
{
    SeedRange *r = arg;
    uint64_t a40, c40, a35, c35, a46, c46, a31, c31, a64, c64;
    jump_coeff(40, &a40, &c40);
    jump_coeff(35, &a35, &c35);
    jump_coeff(46, &a46, &c46);
    jump_coeff(31, &a31, &c31);
    jump_coeff(64, &a64, &c64);

    for(uint64_t seed = r->lo; seed < r->hi; seed++)
    {
        // entry i of the rom sbox is byte (i mod 4) of rand call i+1, so the
        // known prefix pulls a different byte out of each jumped state.
        uint64_t st = a40 * seed + c40;
        uint8_t s39 = (uint8_t)(st >> 56);
        if(mask_of[s39] != g_flip[0])
        {
            continue;
        }
        st = a35 * seed + c35;
        uint8_t k1 = (uint8_t)(st >> 48) ^ s39;
        if(mask_of[k1] != g_flip[1])
        {
            continue;
        }
        st = a46 * seed + c46;
        uint8_t k2 = (uint8_t)(st >> 40) ^ k1;
        if(mask_of[k2] != g_flip[2])
        {
            continue;
        }
        st = a31 * seed + c31;
        uint8_t k3 = (uint8_t)(st >> 48) ^ k2;
        if(mask_of[k3] != g_flip[3])
        {
            continue;
        }
        st = a64 * seed + c64;
        uint8_t k4 = (uint8_t)(st >> 56) ^ k3;
        if(mask_of[k4] != g_flip[4])
        {
            continue;
        }

        pthread_mutex_lock(&g_seed_mu);
        if(g_nseeds < MAX_SEEDS)
        {
            g_seeds[g_nseeds++] = seed;
        }
        pthread_mutex_unlock(&g_seed_mu);
    }
    return NULL;
}

static void dfs_flag(uint8_t prevK, int pos)
{
    if(atomic_load_explicit(&g_solved, memory_order_relaxed))
    {
        return;
    }
    if(pos == g_flaglen)
    {
        g_flag[g_flaglen] = '\0';
        uint8_t h[32];
        SHA256((const unsigned char *)g_flag, g_flaglen, h);
        if(memcmp(h, g_flag_hash, 32) == 0)
        {
            atomic_store_explicit(&g_solved, 1, memory_order_relaxed);
        }
        return;
    }

    for(int k = 0; k<256; k++)
    {
        if(mask_of[k] != g_flip[pos])
        {
            continue;
        }
        uint8_t t = (uint8_t)(k ^ prevK);
        for(int j = 0; j<g_invn[t]; j++)
        {
            int c = g_inv[t][j];
            if(pos == g_flaglen - 1 && charset[c] != '}')
            {
                continue;
            }
            g_flag[pos] = charset[c];
            dfs_flag((uint8_t)k, pos + 1);
            if(atomic_load_explicit(&g_solved, memory_order_relaxed))
            {
                return;
            }
        }
    }
}

static int load_flag_hash(const char *path, uint8_t *out)
{
    uint8_t *buf;
    long len;
    if(!read_file(path, &buf, &len))
    {
        return 0;
    }
    int got = 0;
    for(long i = 0; i + 1 < len && got < 32; )
    {
        int hi = -1, lo = -1;
        while(i < len && !((buf[i] >= '0' && buf[i] <= '9') || (buf[i] >= 'a' && buf[i] <= 'f') ||
                           (buf[i] >= 'A' && buf[i] <= 'F')))
        {
            i++;
        }
        if(i >= len) break;
        char c = (char)buf[i++];
        hi = (c <= '9') ? c - '0' : (c | 0x20) - 'a' + 10;
        while(i < len && !((buf[i] >= '0' && buf[i] <= '9') || (buf[i] >= 'a' && buf[i] <= 'f') ||
                           (buf[i] >= 'A' && buf[i] <= 'F')))
        {
            i++;
        }
        if(i >= len) break;
        c = (char)buf[i++];
        lo = (c <= '9') ? c - '0' : (c | 0x20) - 'a' + 10;
        out[got++] = (uint8_t)((hi << 4) | lo);
    }
    free(buf);
    return got == 32;
}

int main(int argc, char *argv[])
{
    if(argc < 3 || argc > 4)
    {
        printf("Usage: %s <brokenrom.nte> <flag.sha256> [flag_length]\n", argv[0]);
        return 1;
    }

    uint8_t *file;
    long flen;
    if(!read_file(argv[1], &file, &flen) || flen < 40)
    {
        printf("Error: cannot read %s\n", argv[1]);
        return 1;
    }
    if(memcmp(file, "nite", 4) != 0)
    {
        printf("Error: bad magic\n");
        return 1;
    }

    g_romlen = 2 * (int)(flen - 40) / 3;
    int vdl = g_romlen / 2;
    memcpy(g_checksum, file + 4, 32);

    int given_len = 0;
    if(argc == 4)
    {
        char *end;
        long v = strtol(argv[3], &end, 10);
        if(end == argv[3] || *end != '\0' || v < 1 || v > MAX_FLAG || v >= g_romlen)
        {
            printf("Error: flag length must be 1..%d and fit the rom\n", MAX_FLAG);
            return 1;
        }
        given_len = (int)v;
    }

    corrupt_rom = malloc(g_romlen);
    memcpy(corrupt_rom, file + 40 + vdl, g_romlen);
    clean_rom = malloc(g_romlen);
    g_low = malloc(g_romlen);
    g_cand = malloc(sizeof(*g_cand) * g_romlen);
    g_candn = malloc(sizeof(int) * g_romlen);
    g_flip = malloc(g_romlen);

    init_masks();
    compute_low(file + 36, vdl);
    build_candidates();

    // the head length is the flag length. if the challenge supplies it, verify
    // only that depth; otherwise try every length up to the rom's flag buffer
    // and let the first full sha256 match decide.
    int nthreads = (int)sysconf(_SC_NPROCESSORS_ONLN);
    if(nthreads < 1) nthreads = 1;
    if(nthreads > 32) nthreads = 32;

    printf("[*] rom %d bytes, %d threads\n", g_romlen, nthreads);

    int recovered = 0;
    if(given_len > 0)
    {
        printf("[*] key length %d (given)\n", given_len);
        recovered = search_depth(given_len, nthreads);
    }
    else
    {
        for(int n = 1; n <= MAX_FLAG && n < g_romlen && !recovered; n++)
        {
            printf("[*] key length %d\n", n);
            recovered = search_depth(n, nthreads);
        }
    }
    if(!recovered)
    {
        if(given_len > 0)
        {
            printf("Error: no clean rom found at key length %d\n", given_len);
        }
        else
        {
            printf("Error: no clean rom found\n");
        }
        return 1;
    }
    printf("[+] clean rom recovered at key length %d\n", g_best_K);

    for(int i = 0; i<g_best_K; i++)
    {
        g_flip[i] = (uint8_t)(clean_rom[i] ^ corrupt_rom[i]);
    }

    if(!load_flag_hash(argv[2], g_flag_hash))
    {
        printf("Error: cannot parse %s\n", argv[2]);
        return 1;
    }

    g_flaglen = g_best_K;
    g_flag = malloc(g_flaglen + 1);
    memcpy(g_flag, "nite{", 5);
    atomic_store_explicit(&g_solved, 0, memory_order_relaxed);

    printf("[*] sweeping 2^32 time seeds for the prefix masks\n");
    g_nseeds = 0;
    pthread_t *th = malloc(sizeof(pthread_t) * nthreads);
    SeedRange *ranges = malloc(sizeof(SeedRange) * nthreads);
    uint64_t span = (1ULL << 32) / nthreads;
    for(int i = 0; i<nthreads; i++)
    {
        ranges[i].lo = (uint64_t)i * span;
        ranges[i].hi = (i == nthreads - 1) ? (1ULL << 32) : (uint64_t)(i + 1) * span;
        pthread_create(&th[i], NULL, seed_worker, &ranges[i]);
    }
    for(int i = 0; i<nthreads; i++)
    {
        pthread_join(th[i], NULL);
    }

    printf("[+] %d candidate seeds\n", g_nseeds);
    for(int s = 0; s<g_nseeds && !atomic_load_explicit(&g_solved, memory_order_relaxed); s++)
    {
        uint64_t seed = g_seeds[s];
        // the rom cycles a, b, c, d across successive rand calls
        uint64_t st = seed;
        for(int i = 0; i<65; i++)
        {
            st = st * LCG_A + LCG_C;
            g_S[i] = (uint8_t)(st >> (32 + 8 * (i % 4)));
        }

        memset(g_invn, 0, sizeof(g_invn));
        for(int c = 0; c<65; c++)
        {
            int t = g_S[c];
            if(g_invn[t] < MAX_CAND)
            {
                g_inv[t][g_invn[t]++] = (uint8_t)c;
            }
        }

        static const int prefix_idx[5] = {39, 34, 45, 30, 63};
        uint8_t prev = 0;
        for(int i = 0; i<5; i++)
        {
            prev ^= g_S[prefix_idx[i]];
        }

        dfs_flag(prev, 5);
        if(atomic_load_explicit(&g_solved, memory_order_relaxed))
        {
            printf("[+] seed %08llx\n", (unsigned long long)seed);
        }
    }

    free(th);
    free(ranges);

    if(!atomic_load_explicit(&g_solved, memory_order_relaxed))
    {
        printf("Error: flag not recovered\n");
        return 1;
    }

    printf("[+] flag: %s\n", g_flag);

    free(file);
    free(corrupt_rom);
    free(clean_rom);
    free(g_low);
    free(g_cand);
    free(g_candn);
    free(g_flip);
    free(g_flag);
    return 0;
}
