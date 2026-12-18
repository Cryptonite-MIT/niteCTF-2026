#ifndef OPALFS_UAPI_H
#define OPALFS_UAPI_H
#ifdef __KERNEL__
#include <linux/types.h>
#include <linux/ioctl.h>
#include <linux/filter.h>
#else
#include <linux/types.h>
#include <linux/filter.h>
#include <sys/ioctl.h>
#endif

struct opalfs_range {
	__u64 start;
	__u64 len;
};

struct opalfs_flush_rec {
	__u64 start;
	__u64 len;
	__u64 gen;
	__u32 verdict;
	__u32 nr_flushes;
};

#define OPALFS_IOC_SET_POLICY	_IOW('r', 1, struct sock_fprog)
#define OPALFS_IOC_PUNCH		_IOW('r', 2, struct opalfs_range)
#define OPALFS_IOC_FLUSH		_IOW('r', 3, struct opalfs_range)
#define OPALFS_IOC_STAT		_IOR('r', 4, struct opalfs_flush_rec)

#endif
