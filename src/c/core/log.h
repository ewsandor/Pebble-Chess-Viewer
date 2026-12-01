#ifndef CHESS_VIEWER_LOG_H
#define CHESS_VIEWER_LOG_H

#include <pebble.h>

#define CV_LOG_ERROR(...) APP_LOG(APP_LOG_LEVEL_ERROR, __VA_ARGS__)

#if defined(CHESSVIEWER_DEBUG)
#define CV_LOG_WARNING(...) APP_LOG(APP_LOG_LEVEL_WARNING, __VA_ARGS__)
#define CV_LOG_INFO(...) APP_LOG(APP_LOG_LEVEL_INFO, __VA_ARGS__)
#define CV_LOG_DEBUG(...) APP_LOG(APP_LOG_LEVEL_DEBUG, __VA_ARGS__)
#else
#define CV_LOG_WARNING(...) ((void)0)
#define CV_LOG_INFO(...) ((void)0)
#define CV_LOG_DEBUG(...) ((void)0)
#endif

#endif
